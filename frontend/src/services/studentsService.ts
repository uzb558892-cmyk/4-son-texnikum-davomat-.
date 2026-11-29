import type { Student } from '../types';
import { db } from './supabase';
import { invalidateGroupsCache } from './groupsService';

export interface ParentCodeRow {
  student_id: string;
  full_name: string;
  group_id: string;
  group_name: string;
  parent_code: string;
}

const TTL_MS = 300_000;
const cache = new Map<string, { at: number; data: Student[] }>();
const inflight = new Map<string, Promise<Student[]>>();

export function invalidateStudentsCache(): void {
  cache.clear();
  inflight.clear();
}

export const studentsService = {
  async list(groupId?: string, force = false, organizationId?: string | null): Promise<Student[]> {
    const key = `${organizationId || '__all_org__'}::${groupId || '__all__'}`;
    const now = Date.now();
    const hit = cache.get(key);
    if (!force && hit && now - hit.at < TTL_MS) {
      return hit.data;
    }
    const existingInflight = inflight.get(key);
    if (!force && existingInflight) {
      return existingInflight;
    }
    const promise = (async () => {
      try {
        let q = db()
          .from('students_overview')
          .select('id, organization_id, full_name, group_id, group_name, phone, parent_phone, is_active')
          .order('full_name');
        if (organizationId) q = q.eq('organization_id', organizationId);
        if (groupId) q = q.eq('group_id', groupId);
        const { data, error } = await q;
        if (error) throw error;
        const rows = (data ?? []) as Student[];
        cache.set(key, { at: Date.now(), data: rows });
        return rows;
      } finally {
        inflight.delete(key);
      }
    })();
    inflight.set(key, promise);
    return promise;
  },
  async save(s: {
    id?: string;
    full_name: string;
    group_id: string;
    phone?: string | null;
    parent_phone?: string | null;
    organization_id?: string | null;
  }): Promise<void> {
    let orgId = s.organization_id ?? null;
    if (!orgId && s.group_id) {
      const { data: grp } = await db().from('groups').select('organization_id').eq('id', s.group_id).maybeSingle();
      orgId = grp?.organization_id ?? null;
    }
    const payload: Record<string, unknown> = {
      full_name: s.full_name,
      group_id: s.group_id,
      phone: s.phone || null,
      parent_phone: s.parent_phone || null
    };
    if (orgId) payload.organization_id = orgId;
    const q = s.id ? db().from('students').update(payload).eq('id', s.id) : db().from('students').insert(payload);
    const { error } = await q;
    if (error) throw error;
    invalidateStudentsCache();
    invalidateGroupsCache();
  },
  async remove(id: string): Promise<void> {
    const { error } = await db().from('students').delete().eq('id', id);
    if (error) throw error;
    invalidateStudentsCache();
    invalidateGroupsCache();
  },
  async parentCodes(groupId?: string): Promise<ParentCodeRow[]> {
    const { data, error } = await db().rpc('get_parent_codes', { p_group_id: groupId || null });
    if (error) throw error;
    return (data ?? []) as ParentCodeRow[];
  },
};
