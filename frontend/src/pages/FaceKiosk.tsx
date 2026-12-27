import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useOrganization } from '../context/OrganizationContext';
import { studentsService, groupsService, attendanceService } from '../services';
import { todayTashkent } from '../services/dutyService';
import {
  extractFaceDescriptor,
  faceService,
  type FaceDescriptorRow,
  type FaceMatchCandidate,
} from '../services/faceService';
import { db } from '../services/supabase';

interface StudentItem {
  id: string;
  full_name: string;
  group_id: string;
  group_name?: string;
}

interface CandidateView extends FaceMatchCandidate {
  student: StudentItem;
}

interface KioskBanner {
  tone: 'success' | 'warn' | 'info' | 'error';
  title: string;
  subtitle?: string;
}

const COOLDOWN_MS = 45_000;
const RESULT_HOLD_MS = 3_000;
const SCAN_INTERVAL_MS = 2_000;

function playBeep(kind: 'ok' | 'alert') {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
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
      osc.start();
      osc.stop(ctx.currentTime + 0.16);
    } else {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(440, ctx.currentTime);
      osc.frequency.setValueAtTime(330, ctx.currentTime + 0.14);
      gain.gain.setValueAtTime(0.18, ctx.currentTime);
      osc.start();
      osc.stop(ctx.currentTime + 0.32);
    }
    setTimeout(() => {
      ctx.close().catch(() => {});
    }, 500);
  } catch {
    // Audio bloklangan bo'lsa ham davom etsin
  }
}

export default function FaceKiosk() {
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const prevFacingRef = useRef<'user' | 'environment'>(facingMode);
  const { activeOrganizationId } = useOrganization();
  const orgId = activeOrganizationId || '';

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
      const cooldownMapRef = useRef<Map<string, number>>(new Map());
  const resultTimerRef = useRef<number | null>(null);
  const busyRef = useRef<boolean>(false);

  const [running, setRunning] = useState<boolean>(false);
  const [loadingData, setLoadingData] = useState<boolean>(true);
  const [descriptors, setDescriptors] = useState<FaceDescriptorRow[]>([]);
      const [studentsById, setStudentsById] = useState<Map<string, StudentItem>>(new Map());
  const [ambiguousCandidates, setAmbiguousCandidates] = useState<CandidateView[]>([]);
  const [banner, setBanner] = useState<KioskBanner | null>(null);
  const [cameraError, setCameraError] = useState<string>('');

  const todayStr = useMemo(() => todayTashkent(), []);

  const returnToScannerAfter = useCallback((ms = RESULT_HOLD_MS) => {
    if (resultTimerRef.current) {
      window.clearTimeout(resultTimerRef.current);
    }
    resultTimerRef.current = window.setTimeout(() => {
      setBanner(null);
      setAmbiguousCandidates([]);
      busyRef.current = false;
    }, ms);
  }, []);

  const reloadDescriptors = useCallback(async () => {
    if (!orgId) return;
    try {
      const descRows = await faceService.listOrgDescriptors(orgId);
      setDescriptors(descRows || []);
    } catch {
      // Xatolik bo'lsa eski ro'yxat qolsin
    }
  }, [orgId]);

  useEffect(() => {
    const onFocusOrVisible = () => {
      if (document.visibilityState === "visible") {
        void reloadDescriptors();
      }
    };
    window.addEventListener("focus", onFocusOrVisible);
    document.addEventListener("visibilitychange", onFocusOrVisible);
    return () => {
      window.removeEventListener("focus", onFocusOrVisible);
      document.removeEventListener("visibilitychange", onFocusOrVisible);
    };
  }, [reloadDescriptors]);

  const stopCamera = useCallback(() => {
    if (resultTimerRef.current) {
      window.clearTimeout(resultTimerRef.current);
      resultTimerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    busyRef.current = false;
    setRunning(false);
    setAmbiguousCandidates([]);
    setBanner(null);
  }, []);

  useEffect(() => {
    let active = true;
    if (!orgId) {
      setLoadingData(false);
      return;
    }
    setLoadingData(true);

    const svcStudents = studentsService as unknown as {
      list?: (orgId: string) => Promise<unknown[]>;
      getAll?: (orgId: string) => Promise<unknown[]>;
    };
    const svcGroups = groupsService as unknown as {
      list?: (orgId: string) => Promise<unknown[]>;
      getAll?: (orgId: string) => Promise<unknown[]>;
    };

    Promise.all([
      faceService.listOrgDescriptors(orgId),
      svcStudents.list ? svcStudents.list(orgId) : svcStudents.getAll ? svcStudents.getAll(orgId) : Promise.resolve([]),
      svcGroups.list ? svcGroups.list(orgId) : svcGroups.getAll ? svcGroups.getAll(orgId) : Promise.resolve([]),
    ])
      .then(([descRows, stuList, grpList]) => {
        if (!active) return;
        setDescriptors(descRows || []);

        const groupMap = new Map<string, string>();
        for (const rawG of grpList || []) {
          const g = rawG as { id?: string; name?: string; title?: string };
          if (g?.id) groupMap.set(g.id, g.name || g.title || '');
        }

        const map = new Map<string, StudentItem>();
        for (const rawS of stuList || []) {
          const s = rawS as {
            id?: string;
            full_name?: string;
            name?: string;
            group_id?: string;
            group_name?: string;
            groups?: { id?: string; name?: string };
          };
          if (!s?.id) continue;
          const gid = s.group_id || s.groups?.id || '';
          map.set(s.id, {
            id: s.id,
            full_name: s.full_name || s.name || "Noma'lum o'quvchi",
            group_id: gid,
            group_name: s.group_name || s.groups?.name || groupMap.get(gid) || '',
          });
        }
        setStudentsById(map);
      })
      .catch((e: unknown) => {
        if (active) {
          const msg = e instanceof Error ? e.message : "Baza ma'lumotlarini yuklashda xatolik.";
          setCameraError(msg);
        }
      })
      .finally(() => {
        if (active) setLoadingData(false);
      });

    return () => {
      active = false;
    };
  }, [orgId]);

  const processSelectedStudent = useCallback(
    async (student: StudentItem, similarity?: number) => {
      if (!orgId || !student?.id) return;

      const now = Date.now();
      const until = cooldownMapRef.current.get(student.id) || 0;
      if (now < until) {
        setBanner({
          tone: 'info',
          title: "Face ID qilib bo'lgansiz",
          subtitle: `${student.full_name}${student.group_name ? ` · ${student.group_name}` : ''}`,
        });
        returnToScannerAfter(RESULT_HOLD_MS);
        return;
      }

      let alreadyMarked = false;
      try {
        const { data: existingRows, error } = await db()
          .from('attendance')
          .select('id, status')
          .eq('organization_id', orgId)
          .eq('student_id', student.id)
          .eq('lesson_date', todayStr)
          .limit(1);

        if (!error && Array.isArray(existingRows) && existingRows.length > 0) {
          alreadyMarked = true;
        }
      } catch {
        // Tekshiruv xatosida davom etamiz
      }

      cooldownMapRef.current.set(student.id, now + COOLDOWN_MS);
      setAmbiguousCandidates([]);

      if (alreadyMarked) {
        setBanner({
          tone: 'info',
          title: "Face ID qilib bo'lgansiz",
          subtitle: `${student.full_name}${student.group_name ? ` · ${student.group_name}` : ''}`,
        });
        returnToScannerAfter(RESULT_HOLD_MS);
        return;
      }

      try {
        await attendanceService.save([
          {
            student_id: student.id,
            group_id: student.group_id,
            date: todayStr,
            lesson: 1,
            status: 'present',
            skip_after: null,
          },
        ]);

        playBeep('ok');
        setBanner({
          tone: 'success',
          title: `✓ ${student.full_name}`,
          subtitle: `${student.group_name ? `${student.group_name} · ` : ''}Keldi${similarity ? ` (${similarity}%)` : ''}`,
        });
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Qayta urining';
        setBanner({
          tone: 'error',
          title: 'Davomatni saqlashda xatolik',
          subtitle: msg,
        });
      }

      returnToScannerAfter(RESULT_HOLD_MS);
    },
    [orgId, todayStr, returnToScannerAfter]
  );

  const startKiosk = async () => {
    setCameraError('');
    void reloadDescriptors();
    if (!orgId) {
      setCameraError("Texnikum (organization_id) aniqlanmadi.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: facingMode }, width: { ideal: 480 }, height: { ideal: 360 } },
        audio: false,
      });
      streamRef.current = stream;
      setRunning(true);

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Kamerani ochib bo'lmadi.";
      setCameraError(msg);
      stopCamera();
    }
  };

  useEffect(() => {
    if (!running) return;

    const timer = window.setInterval(async () => {
      if (busyRef.current || ambiguousCandidates.length > 0) return;
      const video = videoRef.current;
      if (!video || video.readyState < 2) return;

      busyRef.current = true;
      try {
        const probe = await extractFaceDescriptor(video);
        if (!probe) {
          busyRef.current = false;
          return;
        }

        const matches = faceService.findMatchesAboveThreshold(probe, descriptors, 40);
        if (matches.length === 0) {
          setBanner({
            tone: 'error',
            title: 'Tasdiqlanmadi',
            subtitle: `Yuz bazadagi namunalarga mos kelmadi (chegara 40%) · Bazada: ${descriptors.length} ta namuna`,
          });
          returnToScannerAfter(1800);
          busyRef.current = false;
          return;
        }

        const enriched: CandidateView[] = matches
          .map((m) => {
            const st = studentsById.get(m.student_id);
            if (!st) return null;
            return { ...m, student: st };
          })
          .filter((x): x is CandidateView => Boolean(x));

        if (enriched.length === 0) {
          setBanner({
            tone: 'error',
            title: 'Tasdiqlanmadi',
            subtitle: `Yuz bazadagi namunalarga mos kelmadi (chegara 40%) · Bazada: ${descriptors.length} ta namuna`,
          });
          returnToScannerAfter(1800);
          busyRef.current = false;
          return;
        }

        if (enriched.length === 1) {
          await processSelectedStudent(enriched[0].student, enriched[0].similarity);
        } else {
          playBeep('alert');
          setAmbiguousCandidates(enriched.slice(0, 4));
          setBanner({
            tone: 'warn',
            title: "Bir nechta o'xshash nomzod topildi (40%+)",
            subtitle: "Navbatchi o'quvchidan so'rab to'g'risini tanlang",
          });
        }
      } catch {
        busyRef.current = false;
      }
    }, SCAN_INTERVAL_MS);

    return () => window.clearInterval(timer);
  }, [running, descriptors, studentsById, ambiguousCandidates.length, processSelectedStudent]);

  useEffect(() => {
    return () => stopCamera();
  }, [stopCamera]);

  useEffect(() => {
    if (prevFacingRef.current === facingMode) return;
    prevFacingRef.current = facingMode;
    if (!running) return;
    stopCamera();
    void startKiosk();
  }, [facingMode, running, stopCamera, startKiosk]);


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
          <h1 className="text-xl font-bold text-slate-900">Face ID Kiosk</h1>
          <p className="text-xs text-slate-500">
            Sana: {todayStr} · Bazadagi yuz namunalar: {descriptors.length} ta
          </p>
        </div>
        <div className="flex items-center gap-2">
          {!running ? (
            <button
              type="button"
              disabled={loadingData}
              onClick={startKiosk}
              className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {loadingData ? 'Yuklanmoqda...' : 'Kioskni boshlash'}
            </button>
          ) : (
            <button
              type="button"
              onClick={stopCamera}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              To&apos;xtatish
            </button>
          )}
        </div>
      </div>

      {cameraError && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {cameraError}
        </div>
      )}

      <div className="relative overflow-hidden rounded-2xl border border-slate-200 bg-black">
        
        <button
          type="button"
          onClick={() => setFacingMode((prev) => (prev === 'user' ? 'environment' : 'user'))}
          className="absolute top-3 right-3 z-20 rounded-full bg-slate-900/80 px-3 py-1.5 text-xs font-medium text-white shadow backdrop-blur-sm hover:bg-slate-900"
        >
          {facingMode === 'user' ? 'Orqa kamera' : 'Oldi kamera'}
        </button>
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
          <div className="h-72 w-52 sm:h-80 sm:w-56 rounded-full border-2 border-dashed border-sky-400/95" />
        </div>
        <video
          ref={videoRef}
          playsInline
          muted
          className="h-96 sm:h-[420px] w-full object-cover"
        />
      </div>

      {banner && (
        <div className={`rounded-2xl border p-4 ${bannerStyles[banner.tone]}`}>
          <div className="text-lg font-bold">{banner.title}</div>
          {banner.subtitle && <div className="mt-1 text-sm opacity-90">{banner.subtitle}</div>}
        </div>
      )}

      {ambiguousCandidates.length > 0 && (
        <div className="rounded-2xl border border-amber-200 bg-white p-4 shadow-sm">
          <div className="mb-3 text-sm font-bold text-slate-900">
            Navbatchi tanlovi (2+ mos nomzod):
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {ambiguousCandidates.map((c) => (
              <button
                key={c.student.id}
                type="button"
                onClick={() => processSelectedStudent(c.student, c.similarity)}
                className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-left hover:border-blue-400 hover:bg-blue-50"
              >
                <div>
                  <div className="text-sm font-semibold text-slate-900">{c.student.full_name}</div>
                  {c.student.group_name && (
                    <div className="text-xs text-slate-500">{c.student.group_name}</div>
                  )}
                </div>
                <span className="rounded-lg bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-800">
                  {c.similarity}%
                </span>
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => returnToScannerAfter(100)}
            className="mt-3 rounded-lg border border-slate-200 px-3 py-1.5 text-xs text-slate-600 hover:bg-slate-50"
          >
            Bekor qilish (skanerga qaytish)
          </button>
        </div>
      )}
    </div>
  );
}
