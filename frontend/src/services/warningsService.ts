import type { StudentWarning } from '../types';
import { db } from './supabase';

export const warningsService = {
  async list(groupId?: string, organizationId?: string | null): Promise<StudentWarning[]> {
    const { data, error } = await db().rpc('get_unexcused_warnings', {
      p_group_id: groupId || null,
      p_organization_id: organizationId || null
    });
    if (error) throw error;
    return (data ?? []) as StudentWarning[];
  }
};
