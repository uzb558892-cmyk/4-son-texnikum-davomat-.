import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as faceapi from '@vladmandic/face-api';
import { useOrganization } from '../hooks/useOrganization';
import { studentsService, groupsService } from '../services/dataService';
import { todayTashkent } from '../services/dateService';
import { faceService, type FaceDescriptorRow } from '../services/faceService';
import { db } from '../services/supabase';

interface StudentItem {
  id: string;
  full_name: string;
  group_id?: string | null;
  group_name?: string;
}

interface CandidateView extends StudentItem {
  similarity: number;
}

interface KioskBanner {
  tone: 'success' | 'warn' | 'error' | 'info';
  title: string;
  subtitle?: string;
}

interface FaceOvalBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

const MATCH_THRESHOLD = 0.5;
const FACE_ID_PARA = 1;
const MAX_CANVAS_WIDTH = 640;
const PRIMARY_MODEL_URL = 'https://cdn.jsdelivr.net/npm/@vladmandic/face-api/model/';
const FALLBACK_MODEL_URL = 'https://unpkg.com/@vladmandic/face-api/model/';
const COOLDOWN_MS = 45_000;
const RESULT_HOLD_MS = 3_000;
const SCAN_INTERVAL_MS = 1_200;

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
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, ctx.currentTime);
      gain.gain.setValueAtTime(0.12, ctx.currentTime);
      osc.stop(ctx.currentTime + 0.16);
    } else {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(440, ctx.currentTime);
      osc.frequency.setValueAtTime(330, ctx.currentTime + 0.14);
      gain.gain.setValueAtTime(0.16, ctx.currentTime);
      osc.stop(ctx.currentTime + 0.32);
    }
    setTimeout(() => void ctx.close(), 500);
  } catch {}
}

function normalizeSourceToCanvas(src: HTMLVideoElement): { canvas: HTMLCanvasElement; scale: number } | null {
  const srcW = src.videoWidth;
  const srcH = src.videoHeight;
  if (!srcW || !srcH) return null;
  const scale = srcW > MAX_CANVAS_WIDTH ? MAX_CANVAS_WIDTH / srcW : 1;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(srcW * scale);
  canvas.height = Math.round(srcH * scale);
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
  const srcW = video.videoWidth;
  const srcH = video.videoHeight;
  const dispW = video.clientWidth;
  const dispH = video.clientHeight;
  if (!srcW || !srcH || !dispW || !dispH) return null;
  const origX = box.x / normScale;
  const origY = box.y / normScale;
  const origW = box.width / normScale;
  const origH = box.height / normScale;
  const coverScale = Math.max(dispW / srcW, dispH / srcH);
  const offsetX = (dispW - srcW * coverScale) / 2;
  const offsetY = (dispH - srcH * coverScale) / 2;
  const padX = origW * coverScale * 0.15;
  const padY = origH * coverScale * 0.2;
  return {
    left: Math.max(0, offsetX + origX * coverScale - padX),
    top: Math.max(0, offsetY + origY * coverScale - padY),
    width: origW * coverScale + padX * 2,
    height: origH * coverScale + padY * 2,
  };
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
  if (raw instanceof Float32Array) return raw.length === 128 ? raw : null;
  if (Array.isArray(raw)) {
    const arr = raw.map((v) => Number(v)).filter((n) => Number.isFinite(n));
    return arr.length === 128 ? new Float32Array(arr) : null;
  }
  if (typeof raw === 'string') {
    try {
      return toFloat32Array(JSON.parse(raw));
    } catch {
      return null;
    }
  }
  if (typeof raw === 'object') {
    const arr = Object.values(raw as Record<string, unknown>).map((v) => Number(v)).filter((n) => Number.isFinite(n));
    return arr.length === 128 ? new Float32Array(arr) : null;
  }
  return null;
}

export default function FaceKiosk() {
  const { activeOrganization } = useOrganization();
  const orgId = activeOrganization?.id;

  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const prevFacingRef = useRef<'user' | 'environment'>(facingMode);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const cooldownMapRef = useRef>(new Map());
  const resultTimerRef = useRef<number | null>(null);
  const busyRef = useRef(false);

  const [modelsLoaded, setModelsLoaded] = useState(false);
  const [statusText, setStatusText] = useState('Modellar yuklanmoqda...');
  const [running, setRunning] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [descriptors, setDescriptors] = useState<FaceDescriptorRow[]>([]);
  const [studentsById, setStudentsById] = useState>(new Map());
  const [ambiguousCandidates, setAmbiguousCandidates] = useState<CandidateView[]>([]);
  const [banner, setBanner] = useState<KioskBanner | null>(null);
  const [cameraError, setCameraError] = useState('');
  const [faceBox, setFaceBox] = useState<FaceOvalBox | null>(null);
  const [testMode, setTestMode] = useState(false);

  const todayStr = useMemo(() => todayTashkent(), []);
