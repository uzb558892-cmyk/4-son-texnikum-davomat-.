import React, { useEffect, useRef, useState } from 'react';
import { captureStudentSamples, faceService } from '../services/faceService';
import { useOrganization } from '../context/OrganizationContext';

interface Props {
  studentId: string;
  studentName?: string;
  organizationId?: string | null;
}

export default function StudentFaceEnroll({ studentId, studentName, organizationId }: Props) {
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const prevFacingRef = useRef<'user' | 'environment'>(facingMode);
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
    if (prevFacingRef.current === facingMode) return;
    prevFacingRef.current = facingMode;
    if (!cameraOpen || !orgId || !studentId) return;

    let cancelled = false;
    (async () => {
      try {
        setErrorMsg("");
        setScanning(false);
        setStatusMsg(facingMode === "environment" ? "Orqa kamera ulanmoqda..." : "Oldi kamera ulanmoqda...");

        if (streamRef.current) {
          streamRef.current.getTracks().forEach((t) => t.stop());
          streamRef.current = null;
        }
        if (videoRef.current) {
          videoRef.current.srcObject = null;
        }

        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: facingMode }, width: { ideal: 480 }, height: { ideal: 360 } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }

        setScanning(true);
        setStatusMsg("Yuzni oval ichiga to'g'ri qarating (1 ta tezkor namuna olinadi)...");

        const samples = await captureStudentSamples(videoRef.current!, {
          durationMs: 2500,
          maxSamples: 1,
        });

        if (cancelled) return;

        if (samples.length === 0) {
          setErrorMsg("Yuz aniq ko'rinmadi. Yorug'lik va kamerani tekshirib qayta urining.");
          setScanning(false);
          return;
        }

        await faceService.saveStudentSamples(orgId, studentId, samples);
        const rows = await faceService.getStudentDescriptors(orgId, studentId);
        if (cancelled) return;
        setSavedCount(rows.length);
        setScanning(false);
        setStatusMsg("1 ta namuna muvaffaqiyatli saqlandi!");
        stopCamera();
      } catch (err: any) {
        if (cancelled) return;
        setScanning(false);
        setErrorMsg(err?.message || "Kamerani almashtirishda xatolik yuz berdi.");
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [facingMode, cameraOpen, orgId, studentId]);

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
        video: { facingMode: { ideal: facingMode }, width: { ideal: 480 }, height: { ideal: 360 } },
        audio: false,
      });
      streamRef.current = stream;

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }

      setScanning(true);
      setStatusMsg("Yuzni oval ichiga to'g'ri qarating (1 ta tezkor namuna olinadi)...");

      const samples = await captureStudentSamples(videoRef.current!, {
        durationMs: 2500,
        maxSamples: 1,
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
          <div className="relative overflow-hidden rounded-lg border border-slate-300 bg-black">
            
            <button
              type="button"
              onClick={() => setFacingMode((prev) => (prev === 'user' ? 'environment' : 'user'))}
              className="absolute top-3 right-3 z-20 rounded-full bg-slate-900/80 px-3 py-1.5 text-xs font-medium text-white shadow backdrop-blur-sm hover:bg-slate-900"
            >
              {facingMode === 'user' ? 'Orqa kamera' : 'Oldi kamera'}
            </button>
            <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
              <div className="h-52 w-40 rounded-full border-2 border-dashed border-sky-400/95" />
            </div>
            <video
              ref={videoRef}
              playsInline
              muted
              className="h-64 sm:h-72 w-full object-cover"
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
