import type { ReportQuery, ReportRow } from '../types';
import { db } from './supabase';

async function runReport(q: ReportQuery, organizationId?: string | null): Promise<ReportRow[]> {
  const { data, error } = await db().rpc('get_attendance_report', {
    p_period: q.period,
    p_date: q.date,
    p_group_by: q.groupBy,
    p_group_id: q.groupId || null,
    p_organization_id: organizationId || null
  });
  if (error) throw error;
  return (data ?? []) as ReportRow[];
}

export const reportsService = {
  get: runReport,
  query: runReport
};
