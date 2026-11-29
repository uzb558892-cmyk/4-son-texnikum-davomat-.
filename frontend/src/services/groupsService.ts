import type { Group } from '../types';
import { db } from './supabase';

function sortGroups(list: Group[]): Group[] {
  return [...list].sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })
  );
}

const TTL_MS = 300_000;
const cachedList = new Map<string, { at: number; data: Group[] }>();
const inflightList = new Map<string, Promise<Group[]>>();

export function invalidateGroupsCache(): void {
  cachedList.clear();
  inflightList.clear();
}

export const groupsService = {
  async list(force = false, organizationId?: string | null): Promise<Group[]> {
    const key = organizationId || '__all__';
    const now = Date.now();
    const hit = cachedList.get(key);
    if (!force && hit && now - hit.at < TTL_MS) {
      return hit.data;
    }
    const existing = inflightList.get(key);
    if (!force && existing) {
      return existing;
    }
    const promise = (async () => {
      try {
        let q = db()
          .from('groups_overview')
          .select('id, organization_id, name, course, leader_id, leader_name, student_count')
          .order('name');
        if (organizationId) q = q.eq('organization_id', organizationId);
        const { data, error } = await q;
        if (error) throw error;
        const sorted = sortGroups((data ?? []) as Group[]);
        cachedList.set(key, { at: Date.now(), data: sorted });
        return sorted;
      } finally {
        inflightList.delete(key);
      }
    })();
    inflightList.set(key, promise);
    return promise;
  },
  async save(g: {
    id?: string;
    name: string;
    course: number;
    leader_id?: string | null;
    organization_id?: string | null;
  }): Promise<void> {
    const payload: Record<string, unknown> = {
      name: g.name,
      course: g.course,
      leader_id: g.leader_id ?? null
    };
    if (!g.id && g.organization_id) {
      payload.organization_id = g.organization_id;
    }
    const q = g.id ? db().from('groups').update(payload).eq('id', g.id) : db().from('groups').insert(payload);
    const { error } = await q;
    if (error) throw error;
    invalidateGroupsCache();
  },
  async remove(id: string): Promise<void> {
    const { error } = await db().from('groups').delete().eq('id', id);
    if (error) throw error;
    invalidateGroupsCache();
  }
};
