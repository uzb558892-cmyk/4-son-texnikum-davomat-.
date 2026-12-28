import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as faceapi from "@vladmandic/face-api";
import { useOrganization } from "../context/OrganizationContext";
import { studentsService, groupsService, attendanceService } from "../services";
import { todayTashkent } from "../services/dutyService";
import { faceService, type FaceDescriptorRow, type FaceMatchCandidate } from "../services/faceService";
import { db } from "../services/supabase";

interface StudentItem { id: string; full_name: string; group_id: string; group_name?: string; }
interface CandidateView extends FaceMatchCandidate { student: StudentItem; }
interface KioskBanner { tone: "success" | "warn" | "info" | "error"; title: string; subtitle?: string; }
interface FaceOvalBox { left: number; top: number; width: number; height: number; }

const MATCH_THRESHOLD = 0.5;
const PARAS = [1, 2, 3, 4];
const MAX_CANVAS_WIDTH = 640;
const PRIMARY_MODEL_URL = "https://cdn.jsdelivr.net/npm/@vladmandic/face-api/model/";
const FALLBACK_MODEL_URL = "https://unpkg.com/@vladmandic/face-api/model/";
const COOLDOWN_MS = 45_000;
const RESULT_HOLD_MS = 3_000;
const SCAN_INTERVAL_MS = 1_200;

function playBeep(kind: "ok" | "alert") {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    if (kind === "ok") {
      osc.type = "sine"; osc.frequency.setValueAtTime(880, ctx.currentTime);
      gain.gain.setValueAtTime(0.12, ctx.currentTime); osc.start(); osc.stop(ctx.currentTime + 0.16);
    } else {
      osc.type = "triangle"; osc.frequency.setValueAtTime(440, ctx.currentTime);
      osc.frequency.setValueAtTime(330, ctx.currentTime + 0.14);
      gain.gain.setValueAtTime(0.18, ctx.currentTime); osc.start(); osc.stop(ctx.currentTime + 0.32);
    }
    setTimeout(() => { ctx.close().catch(() => {}); }, 500);
  } catch {}
}

function normalizeSourceToCanvas(source: HTMLVideoElement): { canvas: HTMLCanvasElement; scale: number } | null {
  const srcW = source.videoWidth, srcH = source.videoHeight;
  if (!srcW || !srcH) return null;
  let width = srcW, height = srcH, scale = 1;
  if (width > MAX_CANVAS_WIDTH) { scale = MAX_CANVAS_WIDTH / width; width = MAX_CANVAS_WIDTH; height = Math.round(height * scale); }
  const canvas = document.createElement("canvas"); canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.drawImage(source, 0, 0, width, height);
  return { canvas, scale };
}

function mapBoxToVideoOverlay(
  box: { x: number; y: number; width: number; height: number },
  normScale: number,
  video: HTMLVideoElement
): FaceOvalBox | null {
  const srcW = video.videoWidth, srcH = video.videoHeight, dispW = video.clientWidth, dispH = video.clientHeight;
  if (!srcW || !srcH || !dispW || !dispH) return null;
  const origX = box.x / normScale, origY = box.y / normScale, origW = box.width / normScale, origH = box.height / normScale;
  const coverScale = Math.max(dispW / srcW, dispH / srcH);
  const offsetX = (dispW - srcW * coverScale) / 2, offsetY = (dispH - srcH * coverScale) / 2;
  const padX = origW * coverScale * 0.12, padY = origH * coverScale * 0.18;
  return { left: offsetX + origX * coverScale - padX, top: offsetY + origY * coverScale - padY, width: origW * coverScale + padX * 2, height: origH * coverScale + padY * 2 };
}

async function detectFaceTwoStage(canvas: HTMLCanvasElement) {
  let det = await faceapi.detectSingleFace(canvas, new faceapi.SsdMobilenetv1Options({ minConfidence: 0.2 })).withFaceLandmarks().withFaceDescriptor();
  if (!det) det = await faceapi.detectSingleFace(canvas, new faceapi.TinyFaceDetectorOptions({ inputSize: 512, scoreThreshold: 0.2 })).withFaceLandmarks().withFaceDescriptor();
  return det || null;
}

function toFloat32Array(raw: unknown): Float32Array | null {
  if (!raw) return null;
  if (raw instanceof Float32Array) return raw.length === 128 ? raw : null;
  if (Array.isArray(raw)) { const n = raw.map((v) => Number(v)).filter((x) => Number.isFinite(x)); return n.length === 128 ? new Float32Array(n) : null; }
  if (typeof raw === "string") { try { return toFloat32Array(JSON.parse(raw)); } catch { return null; } }
  if (typeof raw === "object") { const n = Object.values(raw as Record<string, unknown>).map((v) => Number(v)).filter((x) => Number.isFinite(x)); return n.length === 128 ? new Float32Array(n) : null; }
  return null;
}

export default function FaceKiosk() {
  const [facingMode, setFacingMode] = useState<"user" | "environment">("user");
  const prevFacingRef = useRef<"user" | "environment">(facingMode);
  const { activeOrganizationId } = useOrganization();
  const orgId = activeOrganizationId || "";
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const cooldownMapRef = useRef<Map<string, number>>(new Map());
  const resultTimerRef = useRef<number | null>(null);
  const busyRef = useRef<boolean>(false);
  const [modelsLoaded, setModelsLoaded] = useState<boolean>(false);
  const [statusText, setStatusText] = useState<string>("Modellar yuklanmoqda...");
  const [running, setRunning] = useState<boolean>(false);
  const [scanning, setScanning] = useState<boolean>(false);
  const [loadingData, setLoadingData] = useState<boolean>(true);
  const [descriptors, setDescriptors] = useState<FaceDescriptorRow[]>([]);
  const [studentsById, setStudentsById] = useState<Map<string, StudentItem>>(new Map());
  const [ambiguousCandidates, setAmbiguousCandidates] = useState<CandidateView[]>([]);
  const [banner, setBanner] = useState<KioskBanner | null>(null);
  const [cameraError, setCameraError] = useState<string>("");
  const [faceBox, setFaceBox] = useState<FaceOvalBox | null>(null);
  const todayStr = useMemo(() => todayTashkent(), []);
  const [para, setPara] = useState<number>(1);
  const [testMode, setTestMode] = useState<boolean>(false);

  useEffect(() => {
    let active = true;
    const loadFrom = (u: string) => Promise.all([
      faceapi.nets.ssdMobilenetv1.loadFromUri(u), faceapi.nets.tinyFaceDetector.loadFromUri(u),
      faceapi.nets.faceLandmark68Net.loadFromUri(u), faceapi.nets.faceRecognitionNet.loadFromUri(u),
    ]);
    (async () => {
      try {
        setStatusText("Modellar yuklanmoqda (jsdelivr CDN)..."); await loadFrom(PRIMARY_MODEL_URL);
        if (!active) return; setModelsLoaded(true); setStatusText("Modellar tayyor. Kioskni boshlashingiz mumkin.");
      } catch {
        try {
          setStatusText("Asosiy CDN ulanmadi. Zaxira CDN (unpkg) dan yuklanmoqda..."); await loadFrom(FALLBACK_MODEL_URL);
          if (!active) return; setModelsLoaded(true); setStatusText("Modellar tayyor. Kioskni boshlashingiz mumkin.");
        } catch {
          if (!active) return; setModelsLoaded(false);
          setStatusText("Modellarni yuklab bo‘lmadi. Internet aloqasini tekshiring.");
          setCameraError("Face-API modellarini CDN orqali yuklab bo‘lmadi.");
        }
      }
    })();
    return () => { active = false; };
  }, []);

  const returnToScannerAfter = useCallback((ms = RESULT_HOLD_MS) => {
    if (resultTimerRef.current) window.clearTimeout(resultTimerRef.current);
    resultTimerRef.current = window.setTimeout(() => {
      setBanner(null); setAmbiguousCandidates([]); setFaceBox(null); busyRef.current = false; setScanning(false);
      setStatusText("Kamera faol — yuz kutilmoqda...");
    }, ms);
  }, []);

  const loadOrgRosterAndDescriptors = useCallback(async () => {
    if (!orgId) return;
    const sStu = studentsService as unknown as { list?: (o: string) => Promise<unknown[]>; getAll?: (o: string) => Promise<unknown[]> };
    const sGrp = groupsService as unknown as { list?: (o: string) => Promise<unknown[]>; getAll?: (o: string) => Promise<unknown[]> };
    const [descRows, stuList, grpList] = await Promise.all([
      faceService.listOrgDescriptors(orgId),
      sStu.list ? sStu.list(orgId) : sStu.getAll ? sStu.getAll(orgId) : Promise.resolve([]),
      sGrp.list ? sGrp.list(orgId) : sGrp.getAll ? sGrp.getAll(orgId) : Promise.resolve([]),
    ]);
    setDescriptors(descRows || []);
    const gMap = new Map<string, string>();
    for (const rawG of grpList || []) { const g = rawG as { id?: string; name?: string; title?: string }; if (g?.id) gMap.set(g.id, g.name || g.title || ""); }
    const map = new Map<string, StudentItem>();
    for (const rawS of stuList || []) {
      const s = rawS as { id?: string; full_name?: string; name?: string; group_id?: string; group_name?: string; groups?: { id?: string; name?: string } };
      if (!s?.id) continue;
      const gid = s.group_id || s.groups?.id || "";
      map.set(s.id, { id: s.id, full_name: s.full_name || s.name || "Noma'lum o'quvchi", group_id: gid, group_name: s.group_name || s.groups?.name || gMap.get(gid) || "" });
    }
    setStudentsById(map);
  }, [orgId]);

  useEffect(() => {
    const onVis = () => { if (document.visibilityState === "visible") void loadOrgRosterAndDescriptors().catch(() => {}); };
    window.addEventListener("focus", onVis); document.addEventListener("visibilitychange", onVis);
    return () => { window.removeEventListener("focus", onVis); document.removeEventListener("visibilitychange", onVis); };
  }, [loadOrgRosterAndDescriptors]);

  const stopCamera = useCallback(() => {
    if (resultTimerRef.current) { window.clearTimeout(resultTimerRef.current); resultTimerRef.current = null; }
    if (streamRef.current) { streamRef.current.getTracks().forEach((t) => t.stop()); streamRef.current = null; }
    if (videoRef.current) videoRef.current.srcObject = null;
    busyRef.current = false; setScanning(false); setRunning(false); setAmbiguousCandidates([]); setBanner(null); setFaceBox(null);
    if (modelsLoaded) setStatusText("Kiosk to‘xtatildi. Modellar tayyor.");
  }, [modelsLoaded]);

  useEffect(() => {
    let active = true;
    if (!orgId) { setLoadingData(false); return; }
    setLoadingData(true);
    loadOrgRosterAndDescriptors().catch((e: unknown) => {
      if (active) { const m = e instanceof Error ? e.message : "Baza ma'lumotlarini yuklashda xatolik."; setCameraError(m); setStatusText(m); }
    }).finally(() => { if (active) setLoadingData(false); });
    return () => { active = false; };
  }, [orgId, loadOrgRosterAndDescriptors]);

  const processSelectedStudent = useCallback(async (student: StudentItem, similarity?: number) => {
    if (!orgId || !student?.id) return;
    if (testMode) {
      playBeep("ok");
      setAmbiguousCandidates([]);
      setBanner({ tone: "info", title: `Sinov: ${student.full_name}`, subtitle: `Moslik ${similarity ?? 0}% · bazaga yozilmadi` });
      returnToScannerAfter(RESULT_HOLD_MS); return;
    }
    const day = todayTashkent();
    const key = `${student.id}:${day}:${para}`;
    const now = Date.now();
    if (now < (cooldownMapRef.current.get(key) || 0)) {
      setBanner({ tone: "info", title: "Face ID qilib bo'lgansiz", subtitle: `${student.full_name}${student.group_name ? ` · ${student.group_name}` : ""}` });
      setStatusText(`${student.full_name} allaqachon tekshirilgan.`); returnToScannerAfter(RESULT_HOLD_MS); return;
    }
    let alreadyMarked = false;
    try {
      const { data, error } = await db().from("attendance").select("id, status").eq("organization_id", orgId).eq("student_id", student.id).eq("lesson_date", day).eq("para", para).limit(1);
      if (error) throw error;
      if (!error && Array.isArray(data) && data.length > 0) alreadyMarked = true;
    } catch {
      playBeep("alert");
      setBanner({ tone: "error", title: "Tasdiqlanmadi", subtitle: "Oldingi davomatni tekshirib bo'lmadi. Internetni ko'ring." });
      returnToScannerAfter(RESULT_HOLD_MS); return;
    }
    setAmbiguousCandidates([]);
    if (alreadyMarked) {
      cooldownMapRef.current.set(key, now + COOLDOWN_MS);
      setBanner({ tone: "info", title: "Bu para uchun davomat bor", subtitle: `${student.full_name}${student.group_name ? ` · ${student.group_name}` : ""}` });
      setStatusText(`${student.full_name} davomati allaqachon qayd etilgan.`); returnToScannerAfter(RESULT_HOLD_MS); return;
    }
    try {
      await attendanceService.save([{ student_id: student.id, group_id: student.group_id, date: day, lesson: para, status: "present", skip_after: null }]);
      cooldownMapRef.current.set(key, now + COOLDOWN_MS);
      playBeep("ok");
      setBanner({ tone: "success", title: `✓ ${student.full_name}`, subtitle: `${student.group_name ? `${student.group_name} · ` : ""}Keldi${similarity !== undefined ? ` (${similarity}%)` : ""}` });
      setStatusText(`Davomat saqlandi: ${student.full_name}.`);
    } catch (err: unknown) {
      const m = err instanceof Error ? err.message : "Qayta urining";
      playBeep("alert");
      setBanner({ tone: "error", title: "Davomatni saqlashda xatolik", subtitle: m }); setStatusText(`Saqlash xatosi: ${m}`);
    }
    returnToScannerAfter(RESULT_HOLD_MS);
  }, [orgId, para, testMode, returnToScannerAfter]);

  const startKiosk = useCallback(async () => {
    setCameraError("");
    if (!modelsLoaded) { setCameraError("Modellar hali yuklanib bo‘lmadi, biroz kuting."); return; }
    if (!orgId) { setCameraError("Texnikum (organization_id) aniqlanmadi."); return; }
    try {
      setStatusText("Baza va kamera tayyorlanmoqda...");
      await loadOrgRosterAndDescriptors().catch(() => {});
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: facingMode }, width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
      streamRef.current = stream; setRunning(true); setStatusText("Kamera faol — yuz kutilmoqda...");
      if (videoRef.current) { videoRef.current.srcObject = stream; await videoRef.current.play(); }
    } catch (err: unknown) {
      const m = err instanceof Error ? err.message : "Kamerani ochib bo'lmadi.";
      setCameraError(m); setStatusText(`Kamera xatosi: ${m}`); stopCamera();
    }
  }, [modelsLoaded, loadOrgRosterAndDescriptors, orgId, facingMode, stopCamera]);

  useEffect(() => {
    if (!running || !modelsLoaded) return;
    const timer = window.setInterval(async () => {
      if (busyRef.current || ambiguousCandidates.length > 0) return;
      const video = videoRef.current;
      if (!video || video.readyState < 2) return;
      const norm = normalizeSourceToCanvas(video);
      if (!norm) return;
      busyRef.current = true; setScanning(true); setStatusText("Kadrdan yuz aniqlanmoqda...");
      try {
        const det = await detectFaceTwoStage(norm.canvas);
        if (!det) { setFaceBox(null); setStatusText("Kadrda yuz topilmadi — kameraga qarang."); busyRef.current = false; setScanning(false); return; }
        setFaceBox(mapBoxToVideoOverlay(det.detection.box, norm.scale, video));
        const probe = det.descriptor;
        setStatusText("Bazada mos yuz qidirilmoqda...");
        let validVecs = 0; let minDist = 999; const matched: Array<{ student: StudentItem; distance: number; similarity: number }> = [];
        for (const row of descriptors) {
          const st = studentsById.get(row.student_id);
          if (!st) continue;
          const vec = toFloat32Array(row.descriptor);
          if (!vec || vec.length !== probe.length) continue;
          validVecs++; const distance = faceapi.euclideanDistance(probe, vec); if (distance < minDist) minDist = distance;
          if (distance < MATCH_THRESHOLD) matched.push({ student: st, distance, similarity: Math.max(0, Math.min(100, Math.round((1 - distance) * 100))) });
        }
        matched.sort((a, b) => a.distance - b.distance);
        if (!matched.length) {
          playBeep("alert");
          const pct = minDist < 900 ? Math.max(0, Math.round((1 - minDist) * 100)) : 0;
          setBanner({ tone: "error", title: "Tasdiqlanmadi", subtitle: validVecs ? `Mos yuz topilmadi (eng yaqin ${pct}%)` : "Bazada yuz namunasi yo'q" });
          returnToScannerAfter(RESULT_HOLD_MS); return;
        }
        const best = matched[0];
        const close = matched.filter((x) => x.distance - best.distance < 0.08);
        if (close.length === 1) { await processSelectedStudent(best.student, best.similarity); }
        else {
          playBeep("alert");
          setAmbiguousCandidates(close.slice(0, 4).map((c) => ({ student_id: c.student.id, sample_index: 0, similarity: c.similarity, distance: c.distance, student: c.student })));
          setBanner({ tone: "warn", title: "Bir nechta o'xshash nomzod topildi", subtitle: "Navbatchi o'quvchidan so'rab to'g'risini tanlang" });
          setStatusText("Bir nechta nomzod topildi — tanlov kutilmoqda.");
        }
      } catch { setFaceBox(null); setStatusText("Tekshiruv vaqtida xatolik yuz berdi."); playBeep("alert"); setBanner({ tone: "error", title: "Tasdiqlanmadi", subtitle: "Tekshiruvda xatolik" }); returnToScannerAfter(RESULT_HOLD_MS); }
    }, SCAN_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [running, modelsLoaded, descriptors, studentsById, ambiguousCandidates.length, processSelectedStudent, returnToScannerAfter]);

  useEffect(() => () => stopCamera(), [stopCamera]);
  useEffect(() => {
    if (prevFacingRef.current === facingMode) return;
    prevFacingRef.current = facingMode;
    if (!running) return;
    stopCamera(); void startKiosk();
  }, [facingMode, running, stopCamera, startKiosk]);

  const bannerStyles: Record<KioskBanner["tone"], string> = {
    success: "border-emerald-300 bg-emerald-50 text-emerald-900", info: "border-blue-300 bg-blue-50 text-blue-900",
    warn: "border-amber-300 bg-amber-50 text-amber-900", error: "border-red-300 bg-red-50 text-red-900",
  };

  return (
    <div className="mx-auto max-w-2xl space-y-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Face ID Kiosk</h1>
          <p className="text-xs text-slate-500">Sana: {todayStr} · Bazadagi yuz namunalar: {descriptors.length} ta · Holat: {statusText}</p>
        </div>
        <div className="flex items-center gap-2">
          {!running ? (
            <button type="button" disabled={loadingData || !modelsLoaded || scanning} onClick={() => void startKiosk()} className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50">
              {!modelsLoaded ? "Modellar yuklanmoqda..." : loadingData ? "Yuklanmoqda..." : "Kioskni boshlash"}
            </button>
          ) : (
            <button type="button" disabled={scanning} onClick={stopCamera} className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50">
              {scanning ? "Tekshirilmoqda..." : "To'xtatish"}
            </button>
          )}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {PARAS.map((p) => (
          <button key={p} type="button" disabled={scanning || ambiguousCandidates.length > 0} onClick={() => setPara(p)} className={`rounded-xl border px-3 py-2 text-sm font-semibold ${para === p ? "border-blue-600 bg-blue-600 text-white" : "border-slate-300 bg-white text-slate-700"}`}>
            {p}-para
          </button>
        ))}
        <button type="button" disabled={scanning || ambiguousCandidates.length > 0} onClick={() => setTestMode((v) => !v)} className={`rounded-xl border px-3 py-2 text-sm font-semibold ${testMode ? "border-amber-500 bg-amber-100 text-amber-900" : "border-slate-300 bg-white text-slate-700"}`}>
          {testMode ? "Sinov: yoniq (yozilmaydi)" : "Test Matching"}
        </button>
      </div>
      {cameraError && <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{cameraError}</div>}
      <div className="relative overflow-hidden rounded-2xl border border-slate-200 bg-black">
        <button type="button" disabled={scanning} onClick={() => setFacingMode((p) => (p === "user" ? "environment" : "user"))} className="absolute top-3 right-3 z-20 rounded-full bg-slate-900/80 px-3 py-1.5 text-xs font-medium text-white shadow backdrop-blur-sm hover:bg-slate-900 disabled:opacity-50">
          {facingMode === "user" ? "Orqa kamera" : "Oldi kamera"}
        </button>
        {faceBox && (
          <div style={{ left: `${faceBox.left}px`, top: `${faceBox.top}px`, width: `${faceBox.width}px`, height: `${faceBox.height}px` }} className="pointer-events-none absolute z-10 rounded-full border-2 border-emerald-400 shadow-[0_0_12px_rgba(52,211,153,0.65)] transition-all duration-150" />
        )}
        <video ref={videoRef} playsInline muted className="h-96 w-full object-cover sm:h-[420px]" />
      </div>
      {banner && <div className={`rounded-2xl border p-4 ${bannerStyles[banner.tone]}`}><div className="text-lg font-bold">{banner.title}</div>{banner.subtitle && <div className="mt-1 text-sm opacity-90">{banner.subtitle}</div>}</div>}
      {ambiguousCandidates.length > 0 && (
        <div className="rounded-2xl border border-amber-200 bg-white p-4 shadow-sm">
          <div className="mb-3 text-sm font-bold text-slate-900">Navbatchi tanlovi (2+ mos nomzod):</div>
          <div className="grid gap-2 sm:grid-cols-2">
            {ambiguousCandidates.map((c) => (
              <button key={c.student.id} type="button" onClick={() => void processSelectedStudent(c.student, c.similarity)} className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-left hover:border-blue-400 hover:bg-blue-50">
                <div><div className="text-sm font-semibold text-slate-900">{c.student.full_name}</div>{c.student.group_name && <div className="text-xs text-slate-500">{c.student.group_name}</div>}</div>
                <span className="rounded-lg bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-800">{c.similarity}%</span>
              </button>
            ))}
          </div>
          <button type="button" onClick={() => returnToScannerAfter(100)} className="mt-3 rounded-lg border border-slate-200 px-3 py-1.5 text-xs text-slate-600 hover:bg-slate-50">Bekor qilish (skanerga qaytish)</button>
        </div>
      )}
    </div>
  );
}
