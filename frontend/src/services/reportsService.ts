import type { ReportQuery, ReportRow } from '../types';
import { db } from './supabase';

const TTL_MS = 180_000;
const cache = new Map<string, { at: number; data: ReportRow[] }>();

export function invalidateReportsCache(): void {
  cache.clear();
}

async function runReport(q: ReportQuery, organizationId?: string | null): Promise<ReportRow[]> {
  const key = `${organizationId || '__all__'}::${q.period}::${q.date}::${q.groupBy}::${q.groupId || '__all__'}`;
  const now = Date.now();
  const hit = cache.get(key);
  if (hit && now - hit.at < TTL_MS) return hit.data;

  const { data, error } = await db().rpc('get_attendance_report', {
    p_period: q.period,
    p_date: q.date,
    p_group_by: q.groupBy,
    p_group_id: q.groupId || null,
    p_organization_id: organizationId || null
  });
  if (error) throw error;
  const rows = (data ?? []) as ReportRow[];
  cache.set(key, { at: Date.now(), data: rows });
  return rows;
}

export const reportsService = {
  get: runReport,
  query: runReport
};
