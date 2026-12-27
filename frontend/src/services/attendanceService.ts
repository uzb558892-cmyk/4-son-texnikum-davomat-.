import { enqueueAttendance, isNetworkError } from '../offline/queue';
import type { AttendanceRecord } from '../types';
import { db } from './supabase';
import { invalidateDashboardCache } from './dashboardService';

const toUiStatus = (s: string): AttendanceRecord['status'] =>
  s === 'excused_absent' ? 'excused' : s === 'unexcused_absent' ? 'unexcused' : s === 'escaped' ? 'skipped' : 'present';

export interface GroupLockInfo {
  markedBy: string;
  markedByName: string;
  markedByRole: string | null;
  markers: { id: string; name: string; role: string | null }[];
}

const LOCK_TTL_MS = 20_000;
const lockCache = new Map<string, { at: number; data: Record<string, GroupLockInfo> }>();

export function invalidateLocksCache(date?: string): void {
  if (date) {
    for (const k of Array.from(lockCache.keys())) {
      if (k.startsWith(`${date}::`) || k === date) lockCache.delete(k);
    }
  } else {
    lockCache.clear();
  }
}

async function findProtectedFaceStudents(studentIds: string[], date: string): Promise<Set<string>> {
  const protectedIds = new Set<string>();
  const uniqueIds = Array.from(new Set(studentIds.filter(Boolean)));
  if (uniqueIds.length === 0 || !date) return protectedIds;

  try {
    const { data: enrolledRows, error: faceErr } = await db()
      .from('student_face_descriptors')
      .select('student_id')
      .in('student_id', uniqueIds);

    if (faceErr || !Array.isArray(enrolledRows) || enrolledRows.length === 0) {
      return protectedIds;
    }

    const faceStudentIds = Array.from(
      new Set(enrolledRows.map((r: { student_id?: string }) => r.student_id).filter((id): id is string => Boolean(id)))
    );
    if (faceStudentIds.length === 0) return protectedIds;

    const { data: presentRows, error: attErr } = await db()
      .from('attendance')
      .select('student_id, status')
      .eq('lesson_date', date)
      .in('student_id', faceStudentIds);

    if (attErr || !Array.isArray(presentRows)) return protectedIds;

    for (const row of presentRows as Array<{ student_id?: string; status?: string }>) {
      if (row.student_id && row.status === 'present') {
        protectedIds.add(row.student_id);
      }
    }
  } catch {
    // Tarmoq yoki jadval cheklovi bo'lsa ham oddiy davomat bloklanmasin
  }

  return protectedIds;
}

export const attendanceService = {
  async getFaceProtectedStudentIds(studentIds: string[], date: string): Promise<string[]> {
    const set = await findProtectedFaceStudents(studentIds, date);
    return Array.from(set);
  },

  async get(groupId: string, date: string, lesson: number): Promise<AttendanceRecord[]> {
    const { data, error } = await db()
      .from('attendance')
      .select('id, student_id, group_id, lesson_date, para, status, escaped_after_para')
      .eq('group_id', groupId)
      .eq('lesson_date', date)
      .eq('para', lesson);
    if (error) throw error;
    return (data ?? []).map((r: any) => ({
      id: r.id,
      student_id: r.student_id,
      group_id: r.group_id,
      date: r.lesson_date,
      lesson: r.para,
      status: toUiStatus(r.status),
      skip_after: r.escaped_after_para,
    })) as AttendanceRecord[];
  },

  async getGroupLocks(date: string, force = false, organizationId?: string | null): Promise<Record<string, GroupLockInfo>> {
    const cacheKey = `${date}::${organizationId || '__all__'}`;
    const now = Date.now();
    const hit = lockCache.get(cacheKey);
    if (!force && hit && now - hit.at < LOCK_TTL_MS) {
      return hit.data;
    }
    const { data, error } = await db().rpc('get_attendance_markers', { p_from: date, p_to: date });
    if (error) throw error;
    const map: Record<string, GroupLockInfo> = {};
    for (const r of (data ?? []) as any[]) {
      if (!r.group_id || !r.marked_by) continue;
      const marker = { id: r.marked_by, name: r.marker_name ?? "Noma'lum", role: r.marker_role ?? null };
      const info = map[r.group_id];
      if (!info) {
        map[r.group_id] = { markedBy: marker.id, markedByName: marker.name, markedByRole: marker.role, markers: [marker] };
      } else if (!info.markers.some((m) => m.id === marker.id)) {
        info.markers.push(marker);
      }
    }
    lockCache.set(cacheKey, { at: Date.now(), data: map });
    return map;
  },

  async save(rows: AttendanceRecord[]): Promise<void> {
    if (!Array.isArray(rows) || rows.length === 0) return;

    const targetDate = rows[0].date;
    const protectedStudents = await findProtectedFaceStudents(
      rows.map((r) => r.student_id),
      targetDate
    );

    // Faqat allaqachon Face ID orqali 'present' bo'lgan o'quvchini boshqa holatga o'zgartirmaymiz;
    // qolgan barcha o'quvchilar va guruh davomati odatdagidek yoziladi.
    const filteredRows = rows.filter((row) => {
      if (protectedStudents.has(row.student_id) && row.status !== 'present') {
        return false;
      }
      return true;
    });

    if (filteredRows.length === 0) {
      if (targetDate) invalidateLocksCache(targetDate);
      invalidateDashboardCache();
      return;
    }

    const batches = new Map<number, Array<{ student_id: string; status: string; note: null }>>();
    for (const row of filteredRows) {
      const para = row.status === 'skipped' ? (row.skip_after ?? row.lesson) : row.lesson;
      const status =
        row.status === 'skipped'
          ? 'escaped'
          : row.status === 'excused'
          ? 'excused_absent'
          : row.status === 'unexcused'
          ? 'unexcused_absent'
          : 'present';
      const batch = batches.get(para) ?? [];
      batch.push({ student_id: row.student_id, status, note: null });
      batches.set(para, batch);
    }

    const calls = Array.from(batches, ([para, records]) => ({
      group_id: filteredRows[0].group_id,
      lesson_date: filteredRows[0].date,
      para,
      records,
    }));

    for (let k = 0; k < calls.length; k++) {
      const c = calls[k];
      let error: { message?: string } | null = null;
      try {
        const res = await db().rpc('mark_attendance_bulk', {
          p_group_id: c.group_id,
          p_lesson_date: c.lesson_date,
          p_para: c.para,
          p_records: c.records,
        });
        error = res.error;
      } catch (e) {
        error = e as Error;
      }
      if (error) {
        if (isNetworkError(error)) {
          await enqueueAttendance(calls.slice(k));
          break;
        }
        throw error;
      }
    }

    if (targetDate) invalidateLocksCache(targetDate);
    invalidateDashboardCache();
  },
};
