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

export const attendanceService = {
  async get(groupId: string, date: string, lesson: number): Promise<AttendanceRecord[]> {
    const { data, error } = await db().from('attendance')
      .select('id, student_id, group_id, lesson_date, para, status, escaped_after_para')
      .eq('group_id', groupId).eq('lesson_date', date).eq('para', lesson);
    if (error) throw error;
    return (data ?? []).map((r: any) => ({
      id: r.id, student_id: r.student_id, group_id: r.group_id, date: r.lesson_date,
      lesson: r.para, status: toUiStatus(r.status), skip_after: r.escaped_after_para
    })) as AttendanceRecord[];
  },
  async getGroupLocks(date: string, force = false, organizationId?: string | null): Promise<Record<string, GroupLockInfo>> {
    const cacheKey = `${date}::${organizationId || '__all__'}`;
    const now = Date.now();
    const hit = lockCache.get(cacheKey);
    if (!force && hit && now - hit.at < LOCK_TTL_MS) {
      return hit.data;
    }
    // profiles RLS boshqa foydalanuvchi ismini yashiradi, shuning uchun RPC ishlatiladi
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
    const batches = new Map<number, Array<{ student_id: string; status: string; note: null }>>();
    for (const row of rows) {
      const para = row.status === 'skipped' ? (row.skip_after ?? row.lesson) : row.lesson;
      const status = row.status === 'skipped' ? 'escaped'
        : row.status === 'excused' ? 'excused_absent'
        : row.status === 'unexcused' ? 'unexcused_absent' : 'present';
      const batch = batches.get(para) ?? [];
      batch.push({ student_id: row.student_id, status, note: null });
      batches.set(para, batch);
    }
    for (const [para, records] of batches) {
      const { error } = await db().rpc('mark_attendance_bulk', {
        p_group_id: rows[0].group_id, p_lesson_date: rows[0].date,
        p_para: para, p_records: records
      });
      if (error) throw error;
    }
    if (rows[0]?.date) invalidateLocksCache(rows[0].date);
    invalidateDashboardCache();
  }
};
