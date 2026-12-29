import React, { useCallback, useEffect, useRef, useState } from "react";
import { detectFaceHuman } from "../lib/humanFace";
import { profileFaceService } from "../services/faceService";

interface Props {
  profileId: string;
  profileName?: string;
  onSaved?: () => void;
  onClose?: () => void;
}

const MAX_CANVAS_WIDTH = 640;

function normalizeToCanvas(video: HTMLVideoElement) {
  const srcW = video.videoWidth;
  const srcH = video.videoHeight;
  if (!srcW || !srcH) return null;
  let width = srcW;
  let height = srcH;
  if (width > MAX_CANVAS_WIDTH) {
    const scale = MAX_CANVAS_WIDTH / width;
    width = MAX_CANVAS_WIDTH;
    height = Math.round(height * scale);
  }
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.drawImage(video, 0, 0, width, height);
  return canvas;
}

export default function ProfileFaceEnroll({ profileId, profileName, onSaved, onClose }: Props) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [status, setStatus] = useState<string>("Kamera ishga tushirilmoqda...");
  const [busy, setBusy] = useState(false);
  const [hasExisting, setHasExisting] = useState(false);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  }, []);

  useEffect(() => {
    let active = true;
    profileFaceService.getByProfileId(profileId).then((row) => {
      if (active) setHasExisting(Boolean(row));
    }).catch(() => {});

    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: "user" }, audio: false })
      .then((stream) => {
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
        setStatus("Yuzingizni kameraga to'g'ri tuting va «Saqlash» tugmasini bosing.");
      })
      .catch(() => {
        if (active) setStatus("Kameraga ruxsat berilmadi.");
      });

    return () => {
      active = false;
      stopCamera();
    };
  }, [profileId, stopCamera]);

  const handleCapture = async () => {
    if (!videoRef.current || busy) return;
    setBusy(true);
    setStatus("Yuz aniqlanmoqda...");
    try {
      const canvas = normalizeToCanvas(videoRef.current);
      if (!canvas) throw new Error("Kadr olinmadi");
      const res = await detectFaceHuman(canvas);
      const face = res?.face?.[0];
      const emb = face?.embedding;
      if (!emb || emb.length < 64) {
        setStatus("Yuz topilmadi. Yorug'roq joyda kameraga to'g'ri qarang.");
        return;
      }
      await profileFaceService.saveDescriptor(profileId, Array.from(emb));
      setHasExisting(true);
      setStatus("Face ID muvaffaqiyatli saqlandi!");
      if (onSaved) onSaved();
    } catch (e: unknown) {
      setStatus(e instanceof Error ? e.message : "Saqlashda xatolik yuz berdi");
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    setBusy(true);
    try {
      await profileFaceService.deleteByProfileId(profileId);
      setHasExisting(false);
      setStatus("Saqlangan Face ID o'chirildi.");
    } catch (e: unknown) {
      setStatus(e instanceof Error ? e.message : "O'chirishda xatolik yuz berdi");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      {profileName && (
        <div className="text-sm font-medium text-slate-700">
          Profil: <span className="font-bold text-slate-900">{profileName}</span>
          {hasExisting && <span className="ml-2 rounded bg-emerald-100 px-2 py-0.5 text-xs text-emerald-700">Face ID ulangan</span>}
        </div>
      )}
      <div className="relative overflow-hidden rounded-2xl bg-slate-900">
        <video ref={videoRef} playsInline muted className="aspect-[4/3] w-full object-cover" />
      </div>
      <div className="text-xs text-slate-600">{status}</div>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={handleCapture}
          disabled={busy}
          className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
        >
          {busy ? "Kutilmoqda..." : hasExisting ? "Face ID ni yangilash" : "Face ID ni saqlash"}
        </button>
        {hasExisting && (
          <button
            type="button"
            onClick={handleDelete}
            disabled={busy}
            className="rounded-xl border border-rose-200 px-3 py-2 text-sm font-medium text-rose-600 hover:bg-rose-50"
          >
            O'chirish
          </button>
        )}
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="ml-auto rounded-xl border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Yopish
          </button>
        )}
      </div>
    </div>
  );
}
