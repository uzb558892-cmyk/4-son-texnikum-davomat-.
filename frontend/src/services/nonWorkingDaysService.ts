import { supabase } from './supabase';

export interface NonWorkingDay {
  id: string;
  org_id?: string | null;
  day_date: string; // YYYY-MM-DD
  reason: string;
  created_at?: string;
}

function getClient() {
  if (!supabase) {
    throw new Error('Supabase ulanishi topilmadi');
  }
  return supabase;
}

function getDatesInRange(startDate: string, endDate: string): string[] {
  const dates: string[] = [];
  const start = new Date(`${startDate}T00:00:00Z`);
  const end = new Date(`${endDate}T00:00:00Z`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    throw new Error("Sana noto'g'ri kiritilgan");
  }
  if (end < start) {
    throw new Error("Tugash sanasi boshlanish sanasidan oldin bo'lishi mumkin emas");
  }
  for (let d = new Date(start); d <= end; d.setUTCDate(d.getUTCDate() + 1)) {
    dates.push(d.toISOString().slice(0, 10));
  }
  return dates;
}

export async function listNonWorkingDays(orgId?: string | null): Promise<NonWorkingDay[]> {
  const client = getClient();
  let query = client
    .from('non_working_days')
    .select('id, org_id, day_date, reason, created_at')
    .order('day_date', { ascending: false });

  if (orgId) {
    query = query.eq('org_id', orgId);
  }

  const { data, error } = await query;
  if (error) throw error;
  return data ?? [];
}

export async function addNonWorkingDay(
  dayDate: string,
  reason: string,
  orgId?: string | null
): Promise<NonWorkingDay> {
  const client = getClient();
  const { data, error } = await client
    .from('non_working_days')
    .insert({
      day_date: dayDate,
      reason: reason.trim() || 'Dam olish kuni',
      org_id: orgId ?? null,
    })
    .select('id, org_id, day_date, reason, created_at')
    .single();

  if (error) throw error;
  return data as NonWorkingDay;
}

export async function addNonWorkingDayRange(
  startDate: string,
  endDate: string,
  reason: string,
  orgId?: string | null
): Promise<NonWorkingDay[]> {
  const client = getClient();
  const dates = getDatesInRange(startDate, endDate || startDate);
  const cleanReason = reason.trim() || 'Dam olish kuni';

  const rows = dates.map((day_date) => ({
    day_date,
    reason: cleanReason,
    org_id: orgId ?? null,
  }));

  const { data, error } = await client
    .from('non_working_days')
    .upsert(rows, { onConflict: 'org_id,day_date' })
    .select('id, org_id, day_date, reason, created_at');

  if (error) throw error;
  return (data ?? []) as NonWorkingDay[];
}

export async function deleteNonWorkingDay(id: string): Promise<void> {
  const client = getClient();
  const { error } = await client
    .from('non_working_days')
    .delete()
    .eq('id', id);

  if (error) throw error;
}

export async function isNonWorkingDay(dayDate: string, orgId?: string | null): Promise<boolean> {
  const client = getClient();
  let query = client
    .from('non_working_days')
    .select('id')
    .eq('day_date', dayDate)
    .limit(1);

  if (orgId) {
    query = query.eq('org_id', orgId);
  }

  const { data, error } = await query;
  if (error) throw error;
  return (data?.length ?? 0) > 0;
}
