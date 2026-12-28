import React, { useCallback, useEffect, useRef, useState } from "react";
import * as faceapi from "@vladmandic/face-api";
import { faceService } from "../services/faceService";
import { useOrganization } from "../context/OrganizationContext";

interface Props { studentId: string; studentName?: string; organizationId?: string | null; }
interface FaceOvalBox { left: number; top: number; width: number; height: number; }

const MAX_CANVAS_WIDTH = 640;
const PRIMARY_MODEL_URL = "https://cdn.jsdelivr.net/npm/@vladmandic/face-api/model/";
const FALLBACK_MODEL_URL = "https://unpkg.com/@vladmandic/face-api/model/";
const TRACK_INTERVAL_MS = 400;

function normalizeToCanvas(video: HTMLVideoElement) {
  const srcW = video.videoWidth, srcH = video.videoHeight;
  if (!srcW || !srcH) return null;
  let width = srcW, height = srcH, scale = 1;
  if (width > MAX_CANVAS_WIDTH) { scale = MAX_CANVAS_WIDTH / width; width = MAX_CANVAS_WIDTH; height = Math.round(height * scale); }
  const canvas = document.createElement("canvas"); canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.drawImage(video, 0, 0, width, height);
  return { canvas, scale };
}

function mapBoxToOverlay(box: { x: number; y: number; width: number; height: number }, scale: number, video: HTMLVideoElement): FaceOvalBox | null {
  const srcW = video.videoWidth, srcH = video.videoHeight, dispW = video.clientWidth, dispH = video.clientHeight;
  if (!srcW || !srcH || !dispW || !dispH) return null;
  const ox = box.x / scale, oy = box.y / scale, ow = box.width / scale, oh = box.height / scale;
  const cover = Math.max(dispW / srcW, dispH / srcH);
  const offX = (dispW - srcW * cover) / 2, offY = (dispH - srcH * cover) / 2;
  const px = ow * cover * 0.12, py = oh * cover * 0.18;
  return { left: offX + ox * cover - px, top: offY + oy * cover - py, width: ow * cover + px * 2, height: oh * cover + py * 2 };
}

async function detectFace(canvas: HTMLCanvasElement, withDescriptor: boolean) {
  if (withDescriptor) {
    let d = await faceapi.detectSingleFace(canvas, new faceapi.SsdMobilenetv1Options({ minConfidence: 0.2 })).withFaceLandmarks().withFaceDescriptor();
    if (!d) d = await faceapi.detectSingleFace(canvas, new faceapi.TinyFaceDetectorOptions({ inputSize: 512, scoreThreshold: 0.2 })).withFaceLandmarks().withFaceDescriptor();
    return d || null;
  }
  let b = await faceapi.detectSingleFace(canvas, new faceapi.SsdMobilenetv1Options({ minConfidence: 0.2 }));
  if (!b) b = await faceapi.detectSingleFace(canvas, new faceapi.TinyFaceDetectorOptions({ inputSize: 512, scoreThreshold: 0.2 }));
  return b ? { detection: b } : null;
}

export default function StudentFaceEnroll({ studentId, studentName, organizationId }: Props) {
  const [facingMode, setFacingMode] = useState<"user" | "environment">("user");
  const prevFacingRef = useRef<"user" | "environment">(facingMode);
  const { activeOrganizationId } = useOrganization();
  const orgId = organizationId || activeOrganizationId || "";
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [modelsReady, setModelsReady] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [savedCount, setSavedCount] = useState<number>(0);
  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [faceBox, setFaceBox] = useState<FaceOvalBox | null>(null);

  const ensureModels = useCallback(async () => {
    if (modelsReady) return true;
    const load = (u: string) => Promise.all([
      faceapi.nets.ssdMobilenetv1.loadFromUri(u), faceapi.nets.tinyFaceDetector.loadFromUri(u),
      faceapi.nets.faceLandmark68Net.loadFromUri(u), faceapi.nets.faceRecognitionNet.loadFromUri(u),
    ]);
    try { await load(PRIMARY_MODEL_URL); setModelsReady(true); return true; }
    catch {
      try { await load(FALLBACK_MODEL_URL); setModelsReady(true); return true; }
      catch { setErrorMsg("Face-API modellarini yuklab bo'lmadi."); return false; }
    }
  }, [modelsReady]);

  const stopCamera = useCallback(() => {
    if (streamRef.current) { streamRef.current.getTracks().forEach((t) => t.stop()); streamRef.current = null; }
    if (videoRef.current) videoRef.current.srcObject = null;
    setCameraOpen(false); setScanning(false); setFaceBox(null);
  }, []);

  useEffect(() => {
    let cancelled = false;
    if (!orgId || !studentId) return;
    faceService.getStudentDescriptors(orgId, studentId).then((rows) => { if (!cancelled) setSavedCount(rows.length); }).catch(() => {});
    return () => { cancelled = true; };
  }, [orgId, studentId]);

  useEffect(() => {
    if (!cameraOpen || !modelsReady || scanning) return;
    let busy = false;
    const id = window.setInterval(async () => {
      if (busy) return;
      const v = videoRef.current;
      if (!v || v.readyState < 2) return;
      const norm = normalizeToCanvas(v);
      if (!norm) return;
      busy = true;
      try {
        const res = await detectFace(norm.canvas, false);
        setFaceBox(res ? mapBoxToOverlay(res.detection.box, norm.scale, v) : null);
      } catch { setFaceBox(null); }
      finally { busy = false; }
    }, TRACK_INTERVAL_MS);
    return () => window.clearInterval(id);
  }, [cameraOpen, modelsReady, scanning]);

  const captureLiveSamples = useCallback(async (maxSamples = 3, timeoutMs = 6000): Promise<number[][]> => {
    const collected: number[][] = [];
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline && collected.length < maxSamples) {
      const v = videoRef.current;
      if (v && v.readyState >= 2) {
        const norm = normalizeToCanvas(v);
        if (norm) {
          const det = await detectFace(norm.canvas, true);
          if (det && "descriptor" in det && det.descriptor && det.descriptor.length === 128) {
            setFaceBox(mapBoxToOverlay(det.detection.box, norm.scale, v));
            collected.push(Array.from(det.descriptor));
            setStatusMsg(`${collected.length}/${maxSamples} namuna olindi...`);
          } else { setFaceBox(null); }
        }
      }
      await new Promise((r) => window.setTimeout(r, 350));
    }
    return collected;
  }, []);

  const handleStartEnroll = async () => {
    setErrorMsg(""); setStatusMsg("");
    if (!orgId) { setErrorMsg("Texnikum (organization_id) aniqlanmadi."); return; }
    try {
      setStatusMsg("Modellar va kamera tayyorlanmoqda...");
      const ok = await ensureModels();
      if (!ok) return;
      if (streamRef.current) { streamRef.current.getTracks().forEach((t) => t.stop()); streamRef.current = null; }
      setCameraOpen(true); setScanning(true);
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: facingMode }, width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
      streamRef.current = stream;
      if (videoRef.current) { videoRef.current.srcObject = stream; await videoRef.current.play(); }
      setStatusMsg("Kameraga qarang — yuz aniqlanib namuna olinmoqda...");
      const samples = await captureLiveSamples(3, 6000);
      if (samples.length === 0) { setErrorMsg("Yuz aniq ko'rinmadi. Kameraga qarab qayta urining."); setScanning(false); return; }
      setStatusMsg(`${samples.length} ta namuna olindi, bazaga saqlanmoqda...`);
      const saved = await faceService.saveStudentSamples(orgId, studentId, samples);
      setSavedCount(saved.length);
      setStatusMsg(`Face ID saqlandi (${studentName ? studentName + " · " : ""}${saved.length}/3 namuna).`);
      stopCamera();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : "Face ID ni saqlashda xatolik yuz berdi.");
      stopCamera();
    }
  };

  useEffect(() => {
    if (prevFacingRef.current === facingMode) return;
    prevFacingRef.current = facingMode;
    if (!cameraOpen) return;
    void (async () => {
      try {
        setErrorMsg("");
        if (streamRef.current) { streamRef.current.getTracks().forEach((t) => t.stop()); streamRef.current = null; }
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: facingMode }, width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
        streamRef.current = stream;
        if (videoRef.current) { videoRef.current.srcObject = stream; await videoRef.current.play(); }
      } catch (err: unknown) { setErrorMsg(err instanceof Error ? err.message : "Kamerani almashtirishda xatolik."); }
    })();
  }, [facingMode, cameraOpen]);

  useEffect(() => () => stopCamera(), [stopCamera]);

  const handleClear = async () => {
    if (!orgId || !studentId) return;
    setErrorMsg(""); setStatusMsg("");
    try { await faceService.deleteStudentDescriptors(orgId, studentId); setSavedCount(0); setStatusMsg("Face ID namunalari o'chirildi."); }
    catch (err: unknown) { setErrorMsg(err instanceof Error ? err.message : "O'chirishda xatolik yuz berdi."); }
  };

  return (
    <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs font-semibold text-slate-700">Face ID: <span className="font-bold text-slate-900">{savedCount} / 3 namuna</span></div>
        <div className="flex items-center gap-2">
          <button type="button" disabled={scanning} onClick={() => void handleStartEnroll()} className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50">
            {scanning ? "Skanerlanmoqda..." : "Face ID qo'shish"}
          </button>
          {savedCount > 0 && !scanning && (
            <button type="button" onClick={() => void handleClear()} className="rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50">Tozalash</button>
          )}
        </div>
      </div>
      {cameraOpen && (
        <div className="mt-2.5 space-y-2">
          <div className="relative overflow-hidden rounded-lg border border-slate-300 bg-black">
            <button type="button" onClick={() => setFacingMode((prev) => (prev === "user" ? "environment" : "user"))} className="absolute top-3 right-3 z-20 rounded-full bg-slate-900/80 px-3 py-1.5 text-xs font-medium text-white shadow backdrop-blur-sm hover:bg-slate-900">
              {facingMode === "user" ? "Orqa kamera" : "Oldi kamera"}
            </button>
            {faceBox && (
              <div style={{ left: `${faceBox.left}px`, top: `${faceBox.top}px`, width: `${faceBox.width}px`, height: `${faceBox.height}px` }} className="pointer-events-none absolute z-10 rounded-full border-2 border-emerald-400 shadow-[0_0_12px_rgba(52,211,153,0.65)] transition-all duration-150" />
            )}
            <video ref={videoRef} playsInline muted className="h-64 w-full object-cover sm:h-72" />
          </div>
          <button type="button" onClick={stopCamera} className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-700">Kamerani yopish</button>
        </div>
      )}
      {statusMsg && <div className="mt-2 text-xs text-emerald-700">{statusMsg}</div>}
      {errorMsg && <div className="mt-2 text-xs text-red-600">{errorMsg}</div>}
    </div>
  );
}
