import { db } from '../services/supabase';

export interface QueuedCall {
  id: string;
  uid: string;
  at: number;
  group_id: string;
  lesson_date: string;
  para: number;
  records: Array<{ student_id: string; status: string; note: null }>;
}

interface FailedCall {
  id: string;
  at: number;
  text: string;
}

export interface Snapshot {
  pending: number;
  failed: number;
  failedText: string;
  online: boolean;
  syncing: boolean;
}

const QKEY = 'attendance_queue_v1';
const FKEY = 'attendance_failed_v1';

let running = false;
const listeners = new Set<() => void>();

function read<T>(key: string): T[] {
  try {
    const raw = localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

function write(key: string, value: unknown[]): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* joy yetmasa, e'tibor bermaymiz */
  }
}

function compute(): Snapshot {
  const q = read<QueuedCall>(QKEY);
  const f = read<FailedCall>(FKEY);
  return {
    pending: q.reduce((n, c) => n + c.records.length, 0),
    failed: f.length,
    failedText: f[0]?.text ?? '',
    online: typeof navigator === 'undefined' ? true : navigator.onLine,
    syncing: running
  };
}

let snap: Snapshot = compute();

export function refresh(): void {
  const next = compute();
  if (JSON.stringify(next) !== JSON.stringify(snap)) {
    snap = next;
    listeners.forEach((l) => l());
  }
}

export function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function getSnapshot(): Snapshot {
  return snap;
}

export function isNetworkError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  const msg = String((err as { message?: string } | null)?.message ?? err ?? '');
  return /failed to fetch|networkerror|network request failed|load failed|fetch failed|aborted/i.test(msg);
}

function currentUid(): string {
  try {
    const raw = localStorage.getItem('cached_user_profile_v2');
    if (raw) return (JSON.parse(raw) as { id?: string }).id ?? '';
  } catch {
    /* ignore */
  }
  return '';
}

export async function enqueueAttendance(calls: Array<Omit<QueuedCall, 'id' | 'at' | 'uid'>>): Promise<void> {
  const uid = currentUid();
  const q = read<QueuedCall>(QKEY);
  for (const c of calls) {
    q.push({ ...c, uid, id: Math.random().toString(36).slice(2) + Date.now().toString(36), at: Date.now() });
  }
  write(QKEY, q);
  refresh();
}

function removeItem(id: string): void {
  write(QKEY, read<QueuedCall>(QKEY).filter((i) => i.id !== id));
}

export function clearFailed(): void {
  write(FKEY, []);
  refresh();
}

export async function syncQueue(): Promise<void> {
  if (running || typeof navigator === 'undefined' || !navigator.onLine) return;
  const uid = currentUid();
  if (!uid) return;
  const items = read<QueuedCall>(QKEY).filter((i) => !i.uid || i.uid === uid);
  if (items.length === 0) return;
  running = true;
  refresh();
  try {
    for (const item of items) {
      let error: { message?: string } | null = null;
      try {
        const res = await db().rpc('mark_attendance_bulk', {
          p_group_id: item.group_id,
          p_lesson_date: item.lesson_date,
          p_para: item.para,
          p_records: item.records
        });
        error = res.error;
      } catch (e) {
        error = e as Error;
      }
      if (error) {
        const m = String(error.message ?? '');
        if (isNetworkError(error) || /autentifikatsiya|jwt|not authenticated/i.test(m)) break;
        write(FKEY, [...read<FailedCall>(FKEY), { id: item.id, at: Date.now(), text: m || 'Noma\'lum xato' }]);
      }
      removeItem(item.id);
    }
  } finally {
    running = false;
    refresh();
    window.dispatchEvent(new Event('davomat-synced'));
  }
}

let syncStarted = false;

export function startSync(): void {
  if (syncStarted) return;
  syncStarted = true;
  window.addEventListener('online', () => {
    refresh();
    void syncQueue();
  });
  window.addEventListener('offline', refresh);
  let isFlushing = false;
let flushTimer: number | undefined;
if (flushTimer !== undefined) window.clearInterval(flushTimer);
flushTimer = window.setInterval(async () => {
    if (isFlushing) return;
    isFlushing = true;
    try {
      refresh();
      await syncQueue();
    } finally {
      isFlushing = false;
    }
  }, 30000);
  setTimeout(() => void syncQueue(), 3000);
}
