import React, { useEffect, useRef, useState } from 'react';
import { captureStudentSamples, faceService } from '../services/faceService';
import { useOrganization } from '../context/OrganizationContext';

interface Props {
  studentId: string;
  studentName?: string;
  organizationId?: string | null;
}

export default function StudentFaceEnroll({ studentId, studentName, organizationId }: Props) {
  const { activeOrganizationId } = useOrganization();
  const orgId = organizationId || activeOrganizationId || '';

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [cameraOpen, setCameraOpen] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [savedCount, setSavedCount] = useState<number>(0);
  const [statusMsg, setStatusMsg] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string>('');

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraOpen(false);
    setScanning(false);
  };

  useEffect(() => {
    let cancelled = false;
    if (!orgId || !studentId) return;
    faceService
      .getStudentDescriptors(orgId, studentId)
      .then((rows) => {
        if (!cancelled) setSavedCount(rows.length);
      })
      .catch(() => {
        // RLS yoki tarmoq xatosi bo'lsa ham UI to'xtab qolmasin
      });
    return () => {
      cancelled = true;
    };
  }, [orgId, studentId]);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, []);

  const handleStartEnroll = async () => {
    setErrorMsg('');
    setStatusMsg('');

    if (!orgId) {
      setErrorMsg("Texnikum (organization_id) aniqlanmadi.");
      return;
    }

    try {
      setCameraOpen(true);
      setStatusMsg("Kamera ochilmoqda...");

      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
      streamRef.current = stream;

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }

      setScanning(true);
      setStatusMsg("3.5 soniya davomida yuzni to'g'ri qarating (maks. 3 ta namuna)...");

      const samples = await captureStudentSamples(videoRef.current!, {
        durationMs: 3500,
        maxSamples: 3,
      });

      if (samples.length === 0) {
        setErrorMsg("Yuz aniq ko'rinmadi. Yorug'lik va kamerani tekshirib qayta urining.");
        setScanning(false);
        return;
      }

      setStatusMsg(`${samples.length} ta namuna olindi, bazaga saqlanmoqda...`);
      const saved = await faceService.saveStudentSamples(orgId, studentId, samples);
      setSavedCount(saved.length);
      setStatusMsg(
        `Face ID saqlandi (${studentName ? studentName + ' · ' : ''}${saved.length}/3 namuna).`
      );
      stopCamera();
    } catch (err: any) {
      setErrorMsg(err?.message || "Face ID ni saqlashda xatolik yuz berdi.");
      stopCamera();
    }
  };

  const handleClear = async () => {
    if (!orgId || !studentId) return;
    setErrorMsg('');
    setStatusMsg('');
    try {
      await faceService.deleteStudentDescriptors(orgId, studentId);
      setSavedCount(0);
      setStatusMsg("Face ID namunalari o'chirildi.");
    } catch (err: any) {
      setErrorMsg(err?.message || "O'chirishda xatolik yuz berdi.");
    }
  };

  return (
    <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs font-semibold text-slate-700">
          Face ID: <span className="font-bold text-slate-900">{savedCount} / 3 namuna</span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={scanning}
            onClick={handleStartEnroll}
            className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {scanning ? "Skanerlanmoqda..." : "Face ID qo'shish (3–4s)"}
          </button>
          {savedCount > 0 && !scanning && (
            <button
              type="button"
              onClick={handleClear}
              className="rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50"
            >
              Tozalash
            </button>
          )}
        </div>
      </div>

      {cameraOpen && (
        <div className="mt-2.5 space-y-2">
          <div className="overflow-hidden rounded-lg border border-slate-300 bg-black">
            <video
              ref={videoRef}
              playsInline
              muted
              className="h-48 w-full object-cover"
            />
          </div>
          <button
            type="button"
            onClick={stopCamera}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-700"
          >
            Kamerani yopish
          </button>
        </div>
      )}

      {statusMsg && <div className="mt-2 text-xs text-emerald-700">{statusMsg}</div>}
      {errorMsg && <div className="mt-2 text-xs text-red-600">{errorMsg}</div>}
    </div>
  );
}
