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
