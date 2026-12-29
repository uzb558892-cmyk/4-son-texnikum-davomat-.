import { profileFaceService, type ProfileFaceDescriptorRow } from '../services/faceService';
import { detectFaceHuman, compareEmbeddingsHuman, getHuman } from "../lib/humanFace";
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as faceapi from '@vladmandic/face-api';
import { useOrganization } from '../context/OrganizationContext';
import { studentsService, groupsService } from '../services';
import { useAuth } from '../context/AuthContext';
import { useAsync } from '../hooks/useAsync';
import { dutyService, todayTashkent } from '../services/dutyService';
import { faceService, type FaceDescriptorRow } from '../services/faceService';
import { db } from '../services/supabase';
import { teacherOversightService, type KioskMode } from '../services/teacherOversightService';

interface StudentItem { id: string; full_name: string; group_id?: string | null; group_name?: string; }
interface CandidateView extends StudentItem { similarity: number; }
interface KioskBanner { tone: 'success' | 'warn' | 'error' | 'info'; title: string; subtitle?: string; }
interface FaceOvalBox { left: number; top: number; width: number; height: number; }

const MATCH_THRESHOLD = 0.65;
const FACE_ID_PARA = 1;
const MAX_CANVAS_WIDTH = 640;
const PRIMARY_MODEL_URL = 'https://cdn.jsdelivr.net/npm/@vladmandic/face-api/model/';
const FALLBACK_MODEL_URL = 'https://unpkg.com/@vladmandic/face-api/model/';
const COOLDOWN_MS = 45_000;
const RESULT_HOLD_MS = 3_000;
const SCAN_INTERVAL_MS = 200;

function playBeep(kind: 'ok' | 'alert') {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    if (kind === 'ok') {
      osc.type = 'sine'; osc.frequency.setValueAtTime(880, ctx.currentTime);
      gain.gain.setValueAtTime(0.12, ctx.currentTime); osc.stop(ctx.currentTime + 0.16);
    } else {
      osc.type = 'triangle'; osc.frequency.setValueAtTime(440, ctx.currentTime);
      osc.frequency.setValueAtTime(330, ctx.currentTime + 0.14);
      gain.gain.setValueAtTime(0.16, ctx.currentTime); osc.stop(ctx.currentTime + 0.32);
    }
    setTimeout(() => void ctx.close(), 500);
  } catch {}
}

function normalizeSourceToCanvas(src: HTMLVideoElement): { canvas: HTMLCanvasElement; scale: number } | null {
  const srcW = src.videoWidth; const srcH = src.videoHeight;
  if (!srcW || !srcH) return null;
  const scale = srcW > MAX_CANVAS_WIDTH ? MAX_CANVAS_WIDTH / srcW : 1;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(srcW * scale); canvas.height = Math.round(srcH * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.drawImage(src, 0, 0, canvas.width, canvas.height);
  return { canvas, scale };
}

function mapBoxToVideoOverlay(
  box: { x: number; y: number; width: number; height: number },
  normScale: number,
  video: HTMLVideoElement
): FaceOvalBox | null {
  const srcW = video.videoWidth; const srcH = video.videoHeight;
  const dispW = video.clientWidth; const dispH = video.clientHeight;
  if (!srcW || !srcH || !dispW || !dispH) return null;
  const origX = box.x / normScale; const origY = box.y / normScale;
  const origW = box.width / normScale; const origH = box.height / normScale;
  const coverScale = Math.max(dispW / srcW, dispH / srcH);
  const offsetX = (dispW - srcW * coverScale) / 2;
  const offsetY = (dispH - srcH * coverScale) / 2;
  const padX = origW * coverScale * 0.15; const padY = origH * coverScale * 0.2;
  return {
    left: Math.max(0, offsetX + origX * coverScale - padX),
    top: Math.max(0, offsetY + origY * coverScale - padY),
    width: origW * coverScale + padX * 2,
    height: origH * coverScale + padY * 2,
  };
}

function dist2d(a: { x: number; y: number }, b: { x: number; y: number }) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}
function eyeEAR(pts: { x: number; y: number }[]) {
  if (!pts || pts.length < 6) return 0.3;
  const v1 = dist2d(pts[1], pts[5]);
  const v2 = dist2d(pts[2], pts[4]);
  const h = dist2d(pts[0], pts[3]);
  return h > 0 ? (v1 + v2) / (2 * h) : 0.3;
}
function computeEAR(landmarks: faceapi.FaceLandmarks68) {
  return (eyeEAR(landmarks.getLeftEye()) + eyeEAR(landmarks.getRightEye())) / 2;
}

async function detectFaceTwoStage(canvas: HTMLCanvasElement) {
  let det = await faceapi.detectSingleFace(canvas, new faceapi.SsdMobilenetv1Options({ minConfidence: 0.45 })).withFaceLandmarks().withFaceDescriptor();
  if (!det) {
    det = await faceapi.detectSingleFace(canvas, new faceapi.TinyFaceDetectorOptions({ inputSize: 512, scoreThreshold: 0.3 })).withFaceLandmarks().withFaceDescriptor();
  }
  return det ?? null;
}

function toFloat32Array(raw: unknown): Float32Array | null {
  if (!raw) return null;
  if (raw instanceof Float32Array) return raw.length >= 64 ? raw : null;
  if (Array.isArray(raw)) {
    const arr = raw.map((v) => Number(v)).filter((n) => Number.isFinite(n));
    return arr.length >= 64 ? new Float32Array(arr) : null;
  }
  if (typeof raw === 'string') { try { return toFloat32Array(JSON.parse(raw)); } catch { return null; } }
  if (typeof raw === 'object') {
    const arr = Object.values(raw as Record<string, unknown>).map((v) => Number(v)).filter((n) => Number.isFinite(n));
    return arr.length >= 64 ? new Float32Array(arr) : null;
  }
  return null;
}

export default function FaceKiosk() {
  const { user } = useAuth();
  const { activeOrganizationId } = useOrganization();
  const isNavbatchi = user?.role === 'navbatchi';
  const dutyCheck = useAsync(
    () => (user && isNavbatchi ? dutyService.isOnDutyToday(user.id) : Promise.resolve(true)),
    [user?.id, isNavbatchi]
  );
  const dutyChecking = isNavbatchi && dutyCheck.loading;
  const isNavbatchiOffDuty = isNavbatchi && !dutyCheck.loading && dutyCheck.data !== true;
  const orgId = activeOrganizationId;
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const prevFacingRef = useRef<'user' | 'environment'>(facingMode);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const cooldownMapRef = useRef(new Map());
  const resultTimerRef = useRef<number | null>(null);
  const busyRef = useRef(false);
  const blinkPhaseRef = useRef(0); // 0: kutish, 1: yopildi
  const livenessPassedRef = useRef(false);
  const lastSpokenAtRef = useRef(0);
  const playBeep = useCallback((kind: "ok" | "alert" = "ok") => {
    try {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      const ctx = new AC();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = kind === "ok" ? 880 : 440;
      gain.gain.value = 0.15;
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.12);
    } catch {}
  }, []);
  const speakKioskPrompt = useCallback((text: string, beepKind: "ok" | "alert" = "ok") => {
    const now = Date.now();
    if (now - lastSpokenAtRef.current < 2500) return;
    lastSpokenAtRef.current = now;
    playBeep(beepKind);
    try {
      if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
      const synth = window.speechSynthesis;
      synth.resume?.();
      const utter = new SpeechSynthesisUtterance(text);
      const voices = synth.getVoices ? synth.getVoices() : [];
      const pick =
        voices.find((v) => v.lang && v.lang.toLowerCase().startsWith("uz")) ||
        voices.find((v) => v.lang && v.lang.toLowerCase().startsWith("tr")) ||
        voices.find((v) => v.lang && v.lang.toLowerCase().startsWith("ru")) ||
        voices[0];
      if (pick) {
        utter.voice = pick;
        utter.lang = pick.lang;
      } else {
        utter.lang = "tr-TR";
      }
      utter.rate = 0.95;
      utter.volume = 1;
      setTimeout(() => { try { synth.speak(utter); } catch {} }, 80);
    } catch {}
  }, [playBeep]);
  const [modelsLoaded, setModelsLoaded] = useState(false);
  const [statusText, setStatusText] = useState('Modellar yuklanmoqda...');
  const [running, setRunning] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [descriptors, setDescriptors] = useState<FaceDescriptorRow[]>([]);
  const [studentsById, setStudentsById] = useState(new Map());
  const [ambiguousCandidates, setAmbiguousCandidates] = useState<CandidateView[]>([]);
  const [banner, setBanner] = useState<KioskBanner | null>(null);
  const [cameraError, setCameraError] = useState('');
  const [faceBox, setFaceBox] = useState<FaceOvalBox | null>(null);
  const [testMode, setTestMode] = useState(false);
  const [kioskMode, setKioskMode] = useState<KioskMode>('students');
  const [profileDescriptors, setProfileDescriptors] = useState<ProfileFaceDescriptorRow[]>([]);
  const [profilesById, setProfilesById] = useState<Map<string, { id: string; full_name: string; role?: string }>>(new Map());
  const [selectedPara, setSelectedPara] = useState<number>(FACE_ID_PARA);
  const [teacherInput, setTeacherInput] = useState('');
  const [enrolledTeachers, setEnrolledTeachers] = useState(() => teacherOversightService.listTeachers(orgId));

  useEffect(() => {
    setEnrolledTeachers(teacherOversightService.listTeachers(orgId));
  }, [orgId]);

  const handleTeacherVerify = useCallback(async (tokenOrName?: string) => {
    const target = (tokenOrName ?? teacherInput).trim();
    if (!target) {
      playBeep('alert');
      setBanner({ tone: 'warn', title: 'Token yoki ism kiriting', subtitle: "O'qituvchi Face ID tokeni yoki F.I.Sh. ni tanlang." });
      return;
    }
    const res = await teacherOversightService.verifyTeacherFace({
      faceTokenOrName: target,
      para: selectedPara,
      verifiedBy: user?.full_name || user?.email || 'navbatchi',
      orgId,
    });
    setEnrolledTeachers(teacherOversightService.listTeachers(orgId));
    if (res.ok) {
      playBeep('ok');
      setBanner({ tone: 'success', title: "DARS O'TDI (TASDIQLANDI)", subtitle: res.message });
    } else {
      playBeep('alert');
      setBanner({ tone: 'error', title: 'Tasdiqlanmadi', subtitle: res.message });
    }
  }, [teacherInput, selectedPara, user, orgId]);
  const [engine, setEngine] = useState<'faceapi' | 'human'>('human');
  const todayStr = useMemo(() => todayTashkent(), []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        setStatusText('Human AI modellari yuklanmoqda...');
        await getHuman();
        if (!active) return;
        setModelsLoaded(true);
        setStatusText('Human AI tayyor (oflayn).');
      } catch (err) {
        if (!active) return;
        const msg = err instanceof Error ? err.message : String(err);
        setCameraError('Human AI modellarini yuklab bo‘lmadi: ' + msg);
        setStatusText('Model xatosi.');
      }
    })();
    return () => { active = false; };
  }, []);

  const returnToScannerAfter = useCallback((ms: number) => {
    if (resultTimerRef.current) window.clearTimeout(resultTimerRef.current);
    resultTimerRef.current = window.setTimeout(() => {
      setBanner(null);
      setAmbiguousCandidates([]);
      setFaceBox(null);
      blinkPhaseRef.current = 0;
      livenessPassedRef.current = false;
      busyRef.current = false;
      setScanning(true);
      setStatusText('Kamera faol — yuz kutilmoqda...');
    }, ms);
  }, []);

  const loadOrgRosterAndDescriptors = useCallback(async () => {
    if (!orgId) return;
    const [descRows, stuList, grpList] = await Promise.all([
      faceService.listOrgDescriptors(orgId).catch(() => []),
      studentsService.list(undefined, false, orgId).catch(() => []),
      groupsService.list(false, orgId).catch(() => []),
    ]);
    setDescriptors(descRows || []);
    const grpMap = new Map<string, string>();
    for (const g of grpList || []) if (g?.id) grpMap.set(g.id, g.name || '');
    const map = new Map<string, StudentItem>();
    for (const s of stuList || []) {
      if (!s?.id) continue;
      map.set(s.id, {
        id: s.id,
        full_name: s.full_name || '',
        group_id: s.group_id ?? null,
        group_name: s.group_id ? grpMap.get(s.group_id) || '' : '',
      });
    }
    setStudentsById(map);
  }, [orgId]);

  useEffect(() => {
    const onVis = () => { if (document.visibilityState === 'visible') void loadOrgRosterAndDescriptors(); };
    window.addEventListener('focus', onVis);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.removeEventListener('focus', onVis);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [loadOrgRosterAndDescriptors]);

  const stopCamera = useCallback(() => {
    if (resultTimerRef.current) { window.clearTimeout(resultTimerRef.current); resultTimerRef.current = null; }
    try { if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel(); } catch {}
    if (streamRef.current) { streamRef.current.getTracks().forEach((t) => t.stop()); streamRef.current = null; }
    if (videoRef.current) videoRef.current.srcObject = null;
    busyRef.current = false;
    setScanning(false);
    setRunning(false);
    setFaceBox(null);
    if (modelsLoaded) setStatusText('Kiosk to‘xtatildi.');
  }, [modelsLoaded]);

  useEffect(() => {
    if (!orgId) return;
    void loadOrgRosterAndDescriptors().catch((e: unknown) => {
      const msg = e instanceof Error ? e.message : 'Yuklashda xatolik.';
      setCameraError(msg);
    });
  }, [orgId, loadOrgRosterAndDescriptors]);

  const processSelectedStudent = useCallback(
    async (student: StudentItem, similarity?: number) => {
      if (!orgId || !student?.id) return;
      if (testMode) {
        playBeep('ok');
        setAmbiguousCandidates([]);
        setBanner({ tone: 'info', title: `Sinov: ${student.full_name}`, subtitle: `O‘xshashlik: ${similarity ?? 100}%` });
        returnToScannerAfter(RESULT_HOLD_MS);
        return;
      }
      const day = todayTashkent();
      const now = Date.now();
      const lastLockedAt = cooldownMapRef.current.get(student.id) || 0;

      if (now - lastLockedAt < COOLDOWN_MS) {
        cooldownMapRef.current.set(student.id, now);
        setAmbiguousCandidates([]);
        playBeep('ok');
        setBanner({
          tone: 'info',
          title: 'Siz hozir Face ID qilib bo‘ldingiz',
          subtitle: `${student.full_name} • 30 soniya qulf`,
        });
        returnToScannerAfter(RESULT_HOLD_MS);
        return;
      }

      try {
        if (isNavbatchiOffDuty) {
          throw new Error("Bugun sizning navbatchilik kuningiz emas.");
        }
        const { error: rpcErr } = await db().rpc('mark_attendance', {
          p_student_id: student.id,
          p_lesson_date: day,
          p_para: selectedPara,
          p_status: 'present',
          p_note: similarity !== undefined ? `Face ID (Human AI): ${similarity}%` : 'Face ID (Human AI)',
        });
        if (rpcErr) {
          const errText = String(rpcErr.message || '').toLowerCase();
          if (errText.includes('already') || errText.includes('duplicate') || errText.includes('unique')) {
            cooldownMapRef.current.set(student.id, now);
            setAmbiguousCandidates([]);
            playBeep('ok');
            setBanner({
              tone: 'info',
              title: 'Siz ertalab qilib bo‘lgansiz',
              subtitle: student.full_name,
            });
            returnToScannerAfter(RESULT_HOLD_MS);
            return;
          }
          throw rpcErr;
        }
        setAmbiguousCandidates([]);
        cooldownMapRef.current.set(student.id, now);
        playBeep('ok');
        setBanner({
          tone: 'success',
          title: 'KELDI',
          subtitle: `${student.full_name}${similarity !== undefined ? ` • ${similarity}%` : ''}`,
        });
      } catch (err: unknown) {
        playBeep('alert');
        const msg = (err && typeof err === 'object' && 'message' in err) ? String((err as { message: unknown }).message) : 'Saqlanmadi';
        console.error('Attendance RPC error:', err);
        setBanner({ tone: 'error', title: 'Xatolik', subtitle: msg });
      }
      returnToScannerAfter(RESULT_HOLD_MS);
    },
    [orgId, testMode, returnToScannerAfter]
  );

  const startKiosk = useCallback(async () => {
    setCameraError('');
    if (!modelsLoaded || !orgId) return;
    try {
      await loadOrgRosterAndDescriptors();
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode, width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setBanner(null);
      setAmbiguousCandidates([]);
      setRunning(true);
      setScanning(true);
      setStatusText('Kamera faol — yuz kutilmoqda...');
    } catch (err: unknown) {
      setCameraError(err instanceof Error ? err.message : 'Kamera xatosi.');
    }
  }, [modelsLoaded, orgId, facingMode, loadOrgRosterAndDescriptors]);

  useEffect(() => {
    if (!running || !modelsLoaded) return;
    const timer = window.setInterval(async () => {
      if (busyRef.current || ambiguousCandidates.length > 0) return;
      const video = videoRef.current;
      if (!video || video.readyState < 2) return;
      const norm = normalizeSourceToCanvas(video);
      if (!norm) return;
      busyRef.current = true;
      try {
        if (engine === 'human') {
          const hRes = await detectFaceHuman(video);
          const hFace = hRes.face?.[0];
          const emb = hFace?.embedding ? Array.from(hFace.embedding) : [];
          if (!hFace || !hFace.box || !emb.length) {
            setFaceBox(null);
            busyRef.current = false;
            return;
          }
          setFaceBox(mapBoxToVideoOverlay(
            { x: hFace.box[0], y: hFace.box[1], width: hFace.box[2], height: hFace.box[3] },
            norm.scale,
            video
          ));
          const hMatches: { student: StudentItem; dist: number; sim: number }[] = [];
          let closestStudent: { name: string; sim: number } | null = null;
          for (const row of descriptors) {
            const vec = toFloat32Array(row.descriptor);
            const st = studentsById.get(row.student_id);
            if (!st || !vec || vec.length !== emb.length) continue;
            const sim = compareEmbeddingsHuman(Array.from(vec), emb);
            if (!closestStudent || sim > closestStudent.sim) {
              closestStudent = { name: st.full_name || 'O‘quvchi', sim };
            }
            if (sim >= 80) {
              hMatches.push({ student: st, dist: (100 - sim) / 100, sim });
            }
          }
          hMatches.sort((a, b) => b.sim - a.sim);
          if (!hMatches.length) {
            setStatusText(
              closestStudent
                ? `Mos kelmadi — eng yaqini: ${closestStudent.name} (${closestStudent.sim.toFixed(1)}%, chegara: 80%)`
                : descriptors.length
                  ? 'Human AI: yuz mos kelmadi (vektor formatini tekshiring).'
                  : 'Bazada yuz namunasi yo‘q.'
            );
            busyRef.current = false;
            return;
          }
          await processSelectedStudent(hMatches[0].student, hMatches[0].sim);
          busyRef.current = false;
          return;
        }
      } catch {
        setFaceBox(null);
        busyRef.current = false;
      }
    }, SCAN_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [running, modelsLoaded, testMode, engine, ambiguousCandidates.length, descriptors, studentsById, processSelectedStudent, returnToScannerAfter, speakKioskPrompt]);

  useEffect(() => {
    if (prevFacingRef.current === facingMode) return;
    prevFacingRef.current = facingMode;
    if (running) { stopCamera(); void startKiosk(); }
  }, [facingMode, running, stopCamera, startKiosk]);

  useEffect(() => () => stopCamera(), [stopCamera]);

  const bannerStyles: Record<KioskBanner['tone'], string> = {
    success: 'border-emerald-300 bg-emerald-50 text-emerald-900',
    info: 'border-blue-300 bg-blue-50 text-blue-900',
    warn: 'border-amber-300 bg-amber-50 text-amber-900',
    error: 'border-red-300 bg-red-50 text-red-900',
  };

  return (
    <div className="mx-auto max-w-2xl space-y-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold">Face ID Kiosk</h1>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-slate-500">Sana: {todayStr} • Namunalar: {descriptors.length} • {statusText}</p>
            <div className="flex items-center gap-1 rounded-lg border p-0.5 text-xs">
              <button type="button" onClick={() => setEngine('faceapi')} className={`rounded-md px-2 py-1 ${engine === 'faceapi' ? 'bg-slate-900 text-white' : 'text-slate-600'}`}>Face-API</button>
              <button type="button" onClick={() => setEngine('human')} className={`rounded-md px-2 py-1 ${engine === 'human' ? 'bg-emerald-600 text-white' : 'text-slate-600'}`}>Human AI</button>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {!running ? (
            <button type="button" disabled={!modelsLoaded || !orgId} onClick={() => void startKiosk()} className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
              {modelsLoaded ? 'Boshlash' : 'Yuklanmoqda...'}
            </button>
          ) : (
            <button type="button" onClick={stopCamera} className="rounded-xl border px-4 py-2 text-sm font-semibold">
              {scanning ? 'Tekshirilmoqda...' : 'To‘xtatish'}
            </button>
          )}
          <button type="button" onClick={() => setFacingMode((m) => (m === 'user' ? 'environment' : 'user'))} className="rounded-xl border px-3 py-2 text-sm font-semibold">
            {facingMode === 'user' ? 'Orqa kamera' : 'Old kamera'}
          </button>
          <button type="button" onClick={() => setTestMode((v) => !v)} className={`rounded-xl border px-3 py-2 text-sm font-semibold ${testMode ? 'bg-amber-100' : ''}`}>
            {testMode ? 'Sinov: Yoniq' : 'Test Matching'}
          </button>
        </div>
      </div>
      {cameraError && <div className="rounded-xl border border-red-300 bg-red-50 p-3 text-sm text-red-800">{cameraError}</div>}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-white p-3 shadow-sm">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setKioskMode('students')}
            className={`rounded-xl px-3.5 py-2 text-sm font-semibold ${kioskMode === 'students' ? 'bg-blue-600 text-white' : 'border text-slate-700'}`}
          >
            O'quvchilar davomati
          </button>
          <button
            type="button"
            onClick={() => setKioskMode('teachers')}
            className={`rounded-xl px-3.5 py-2 text-sm font-semibold ${kioskMode === 'teachers' ? 'bg-emerald-600 text-white' : 'border text-slate-700'}`}
          >
            O'qituvchilar davomati
          </button>
        </div>
        <div className="flex items-center gap-2 text-sm">
          <span className="font-medium text-slate-600">Para:</span>
          <select
            value={selectedPara}
            onChange={(e) => setSelectedPara(Number(e.target.value))}
            className="rounded-xl border px-3 py-1.5 font-semibold"
          >
            <option value={1}>1-para</option>
            <option value={2}>2-para</option>
            <option value={3}>3-para</option>
            <option value={4}>4-para</option>
          </select>
        </div>
      </div>
      {kioskMode === 'teachers' && (
        <div className="space-y-2 rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4">
          <div className="text-sm font-bold text-emerald-950">O'qituvchi Face ID tasdig'i ({selectedPara}-para — dars o'tdi)</div>
          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              value={teacherInput}
              onChange={(e) => setTeacherInput(e.target.value)}
              placeholder="Face ID token (masalan: FACE_T_101) yoki F.I.Sh."
              className="min-w-[220px] flex-1 rounded-xl border bg-white px-3 py-2 text-sm"
            />
            <button
              type="button"
              onClick={() => void handleTeacherVerify()}
              className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white"
            >
              Dars o'tdi deb tasdiqlash
            </button>
          </div>
          {enrolledTeachers.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {enrolledTeachers.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => { setTeacherInput(t.face_token); void handleTeacherVerify(t.face_token); }}
                  className="rounded-lg border border-emerald-300 bg-white px-2.5 py-1 text-xs font-medium text-emerald-900"
                >
                  {t.full_name} ({t.rating} ball)
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      <div className="relative overflow-hidden rounded-2xl border bg-black">
        {faceBox && <div style={{ left: `${faceBox.left}px`, top: `${faceBox.top}px`, width: `${faceBox.width}px`, height: `${faceBox.height}px` }} className="pointer-events-none absolute z-10 rounded-full border-2 border-emerald-400" />}
        <video ref={videoRef} playsInline muted className="h-[420px] w-full object-cover" />
      </div>
      {banner && (
        <div className={`rounded-2xl border p-4 ${bannerStyles[banner.tone]}`}>
          <div className="text-lg font-bold">{banner.title}</div>
          {banner.subtitle && <div className="mt-1 text-sm">{banner.subtitle}</div>}
        </div>
      )}
      {ambiguousCandidates.length > 0 && (
        <div className="rounded-2xl border bg-white p-4">
          <div className="mb-2 text-sm font-semibold">Nomzod tanlang:</div>
          <div className="grid gap-2 sm:grid-cols-2">
            {ambiguousCandidates.map((c) => (
              <button key={c.id} type="button" onClick={() => void processSelectedStudent(c, c.similarity)} className="flex justify-between rounded-xl border p-2.5 text-left">
                <span>{c.full_name}</span>
                <span className="font-bold">{c.similarity}%</span>
              </button>
            ))}
          </div>
          <button type="button" onClick={() => returnToScannerAfter(100)} className="mt-2 rounded-lg border px-3 py-1 text-xs">Bekor qilish</button>
        </div>
      )}
    </div>
  );
}
