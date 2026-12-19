import { db } from './supabase';

export interface GroupStatRow {
  student_id: string;
  student_name: string;
  present_cnt: number;
  excused_cnt: number;
  unexcused_cnt: number;
  escaped_cnt: number;
  total_cnt: number;
}

export const statistikaService = {
  async groupStats(groupId: string, from: string, to: string): Promise<GroupStatRow[]> {
    const { data, error } = await db().rpc('get_group_stats', {
      p_group_id: groupId,
      p_from: from,
      p_to: to
    });
    if (error) throw error;
    return (data ?? []) as GroupStatRow[];
  }
};
