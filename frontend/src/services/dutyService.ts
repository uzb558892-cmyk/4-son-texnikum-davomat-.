import { db } from './supabase';

export interface DutyRow {
  id: string; // jadvalda noyob kalit
  ref_id: string; // bazadagi haqiqiy id
  duty_user_id: string;
  duty_date: string; // YYYY-MM-DD
  name: string | null;
  source: 'date' | 'weekly';
}

/** Bugungi sana, Asia/Tashkent bo'yicha (YYYY-MM-DD). */
export function todayTashkent(): string {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Tashkent' });
}

function isoWeekday(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  const w = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return w === 0 ? 7 : w;
}

interface ListRow {
  ref_id: string;
  duty_date: string;
  duty_user_id: string;
  full_name: string | null;
  source: 'date' | 'weekly';
}

export const dutyService = {
  async list(month: string, organizationId?: string | null): Promise<DutyRow[]> {
    const [y, m] = month.split('-').map(Number);
    const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const from = `${month}-01`;
    const to = `${month}-${String(last).padStart(2, '0')}`;
    const { data, error } = await db().rpc('duty_schedule_list', {
      p_from: from,
      p_to: to,
      p_org: organizationId ?? null
    });
    if (error) throw error;
    return ((data ?? []) as ListRow[]).map((r) => ({
      id: `${r.source}:${r.ref_id}:${r.duty_date}`,
      ref_id: r.ref_id,
      duty_user_id: r.duty_user_id,
      duty_date: r.duty_date,
      name: r.full_name,
      source: r.source
    }));
  },

  async add(
    userId: string,
    date: string,
    createdBy: string,
    organizationId?: string | null,
    weekly = false
  ): Promise<void> {
    const org = organizationId ? { organization_id: organizationId } : {};
    let err: unknown = null;
    if (weekly) {
      const wd = isoWeekday(date);
      if (wd === 7) throw new Error("Yakshanba uchun haftalik navbatchilik yo'q");
      const { error } = await db()
        .from('duty_weekly')
        .insert({ duty_user_id: userId, weekday: wd, created_by: createdBy, ...org });
      err = error;
    } else {
      const { error } = await db()
        .from('duty_schedule')
        .insert({ duty_user_id: userId, duty_date: date, created_by: createdBy, ...org });
      err = error;
    }
    if (err) {
      if ((err as { code?: string }).code === '23505') {
        throw new Error("Bu navbatchi shu kunga allaqachon qo'shilgan");
      }
      throw err;
    }
  },

  async isOnDutyToday(userId: string): Promise<boolean> {
    const today = todayTashkent();
    const wd = isoWeekday(today);
    const [a, b] = await Promise.all([
      db().from('duty_schedule').select('id').eq('duty_user_id', userId).eq('duty_date', today).limit(1),
      db().from('duty_weekly').select('id').eq('duty_user_id', userId).eq('weekday', wd).limit(1)
    ]);
    if (a.error) throw a.error;
    if (b.error) throw b.error;
    return (a.data?.length ?? 0) > 0 || (b.data?.length ?? 0) > 0;
  },

  async remove(row: DutyRow): Promise<void> {
    const table = row.source === 'weekly' ? 'duty_weekly' : 'duty_schedule';
    const { error } = await db().from(table).delete().eq('id', row.ref_id);
    if (error) throw error;
  }
};
