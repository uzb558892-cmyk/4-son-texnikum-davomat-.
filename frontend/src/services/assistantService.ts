import { db } from './supabase';
import { invalidateGroupsCache } from './groupsService';
import { invalidateStudentsCache } from './studentsService';
import { dutyService, todayTashkent } from './dutyService';
import { invalidateDashboardCache } from './dashboardService';
import { invalidateLocksCache } from './attendanceService';
import { answerQuestion } from './assistantQueries';
import { buildMore, type Step } from './assistantMore';
import type { Table } from '../utils/readTable';

export interface AiAction { name: string; args: Record<string, any> }
export type PlanStep = Step;
interface GroupRef { id: string | null; name: string; course: number | null }

const norm = (s: string) => String(s ?? '').toLowerCase().replace(/[‘’ʻʼ`']/g, "'").replace(/\s+/g, ' ').trim();
const groupKey = (s: string) => norm(s).replace(/[\s-]*guruh.*$/, '').replace(/[\s-]/g, '');

async function loadGroups(orgId: string): Promise<GroupRef[]> {
  const { data, error } = await db().from('groups').select('id, name, course').eq('organization_id', orgId);
  if (error) throw error;
  return (data ?? []) as GroupRef[];
}

async function loadStudents(groupId: string | null) {
  if (!groupId) return [];
  const { data, error } = await db().from('students').select('id, full_name, is_active').eq('group_id', groupId).eq('is_active', true);
  if (error) throw error;
  return (data ?? []) as { id: string; full_name: string; is_active: boolean }[];
}

export interface ChatTurn { role: 'user' | 'ai'; text: string }

export async function askAssistant(message: string, orgId: string, table: Table | null, history: ChatTurn[] = []) {
  const groups = await loadGroups(orgId);
  const { data, error } = await db().functions.invoke('ai-assistant', {
    body: {
      message,
      history,
      groups: groups.map((g) => ({ name: g.name, course: g.course })),
      // AI'ga faqat ustun nomlari va qatorlar soni boradi
      file: table ? { columns: table.headers, rowCount: table.rows.length } : null
    }
  });
  if (error) {
    const detail = await (error as any).context?.json?.().catch(() => null);
    throw new Error(detail?.error ?? error.message);
  }
  return data as { actions: AiAction[]; reply: string };
}

export async function buildPlan(actions: AiAction[], orgId: string, table: Table | null): Promise<PlanStep[]> {
  const groups = await loadGroups(orgId);

  const find = (name: string): GroupRef => {
    const exact = groups.filter((g) => norm(g.name) === norm(name));
    const found = exact.length ? exact : groups.filter((g) => groupKey(g.name) === groupKey(name));
    if (found.length !== 1) throw new Error(found.length ? `"${name}" nomiga bir nechta guruh mos keldi` : `"${name}" guruhi topilmadi`);
    return found[0];
  };
  // Shu rejada yaratiladigan guruhning id'si bajarilgandan keyin paydo bo'ladi
  const idOf = (g: GroupRef) => {
    if (!g.id) throw new Error(`"${g.name}" guruhi hali yaratilmagan`);
    return g.id;
  };
  const check = (res: { error: any }) => { if (res.error) throw res.error; };
  const checkCourse = (c: unknown) => {
    const n = Number(c);
    if (!Number.isInteger(n) || n < 1 || n > 4) throw new Error('Kurs 1 dan 4 gacha bo\'lishi kerak');
    return n;
  };
  const checkDate = (d: unknown) => {
    const s = d ? String(d) : todayTashkent();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(Date.parse(s))) throw new Error("Sana noto'g'ri");
    return s;
  };
  const pick = async (g: GroupRef, names: string[]) => {
    const students = await loadStudents(g.id);
    return names.map((n) => {
      const found = students.filter((s) => norm(s.full_name) === norm(n));
      if (found.length !== 1) throw new Error(found.length ? `"${n}" ismli bir nechta o'quvchi bor` : `"${n}" ${g.name} guruhida topilmadi`);
      return found[0];
    });
  };
  const addStep = async (groupName: string, people: { full_name: string; phone?: string; parent_phone?: string }[]): Promise<PlanStep> => {
    const g = find(groupName);
    const seen = new Set((await loadStudents(g.id)).map((s) => norm(s.full_name)));
    const fresh: typeof people = [];
    let duplicate = 0, bad = 0;
    for (const p of people) {
      const name = p.full_name.replace(/\s+/g, ' ').trim();
      if (name.length < 2 || name.length > 120) { bad++; continue; }
      if (seen.has(norm(name))) { duplicate++; continue; }
      seen.add(norm(name));
      fresh.push({ ...p, full_name: name });
    }
    const title = `${g.name}: ${fresh.length} ta o'quvchi qo'shiladi`;
    const details = [...fresh.map((p) => p.full_name)];
    if (duplicate) details.unshift(`${duplicate} ta takroriy ism tashlab ketiladi`);
    if (bad) details.unshift(`${bad} ta noto'g'ri qator tashlab ketiladi`);
    if (!fresh.length) return { title, details, error: "Qo'shiladigan yangi o'quvchi yo'q" };
    return {
      title, details,
      run: async () => check(await db().from('students').insert(fresh.map((p) => ({
        full_name: p.full_name,
        group_id: idOf(g),
        organization_id: orgId,
        phone: p.phone?.slice(0, 32) || null,
        parent_phone: p.parent_phone?.slice(0, 32) || null
      }))))
    };
  };

  const build = async ({ name, args }: AiAction): Promise<PlanStep> => {
    if (name === 'create_group') {
      const gname = String(args.name ?? '').trim();
      const course = checkCourse(args.course);
      if (!gname || gname.length > 60) throw new Error("Guruh nomi noto'g'ri");
      if (groups.some((g) => norm(g.name) === norm(gname))) throw new Error(`"${gname}" guruhi allaqachon bor`);
      const g: GroupRef = { id: null, name: gname, course };
      groups.push(g);
      return {
        title: `Yangi guruh: ${gname}, ${course}-kurs`, details: [],
        run: async () => {
          const { data, error } = await db().from('groups').insert({ name: gname, course, organization_id: orgId }).select('id').single();
          if (error) throw error;
          g.id = data.id;
        }
      };
    }
    if (name === 'update_group') {
      const g = find(args.group);
      const patch: { name?: string; course?: number } = {};
      if (args.course != null) patch.course = checkCourse(args.course);
      if (args.new_name) patch.name = String(args.new_name).trim();
      if (!Object.keys(patch).length) throw new Error("Nimani o'zgartirish aytilmadi");
      const what = [patch.course ? `kurs: ${g.course ?? '—'} → ${patch.course}` : '', patch.name ? `nom: ${g.name} → ${patch.name}` : ''].filter(Boolean);
      return { title: `Guruh o'zgaradi: ${g.name}`, details: what, run: async () => check(await db().from('groups').update(patch).eq('id', idOf(g))) };
    }
    if (name === 'add_students') {
      return addStep(args.group, (args.names ?? []).map((n: string) => ({ full_name: String(n) })));
    }
    if (name === 'add_students_from_file') {
      if (!table) throw new Error('Fayl yuklanmagan');
      const col = (h?: string) => (h ? table.headers.findIndex((x) => norm(x) === norm(h)) : -1);
      const nameCols = (args.name_columns ?? []).map((h: string) => col(h));
      if (!nameCols.length || nameCols.includes(-1)) throw new Error('Faylda ism ustuni aniqlanmadi');
      const phone = col(args.phone_column), parent = col(args.parent_phone_column);
      return addStep(args.group, table.rows.map((r) => ({
        full_name: nameCols.map((i: number) => r[i] ?? '').join(' '),
        phone: r[phone], parent_phone: r[parent]
      })));
    }
    if (name === 'move_students') {
      const from = find(args.from_group), to = find(args.to_group);
      const students = args.names?.length ? await pick(from, args.names) : (await loadStudents(from.id)).filter((s) => s.is_active);
      if (!students.length) throw new Error("O'tkaziladigan o'quvchi yo'q");
      return {
        title: `${students.length} ta o'quvchi: ${from.name} → ${to.name}`,
        details: students.map((s) => s.full_name),
        run: async () => check(await db().from('students').update({ group_id: idOf(to) }).in('id', students.map((s) => s.id)))
      };
    }
    if (name === 'set_students_active') {
      const g = find(args.group);
      const students = await pick(g, args.names ?? []);
      const active = args.active === true;
      if (!students.length) throw new Error('Ism aytilmadi');
      return {
        title: `${g.name}: ${students.length} ta o'quvchi ${active ? 'faollashtiriladi' : 'nofaol qilinadi'}`,
        details: students.map((s) => s.full_name),
        run: async () => check(await db().from('students').update({ is_active: active }).in('id', students.map((s) => s.id)))
      };
    }
    if (name === 'show_info') {
      const group = args.group ? find(args.group) : null;
      return { info: true, ...(await answerQuestion(args, orgId, checkDate(args.date), group, groups)) };
    }
    if (name === 'mark_attendance') {
      const g = find(args.group);
      const date = checkDate(args.date);
      if (date > todayTashkent()) throw new Error("Kelajak sanasiga davomat belgilab bo'lmaydi");
      const status = ({ present: 'present', excused: 'excused_absent', unexcused: 'unexcused_absent' } as Record<string, string>)[args.status];
      if (!status) throw new Error("Holat aytilmadi: keldi, sababli yoki sababsiz");
      if (!args.names?.length && args.everyone !== true) throw new Error('Kimlarni belgilash aytilmadi');
      const students = args.names?.length ? await pick(g, args.names) : (await loadStudents(g.id)).filter((s) => s.is_active);
      if (!students.length) throw new Error("O'quvchi topilmadi");
      const label = ({ present: 'Keldi', excused: 'Sababli', unexcused: 'Sababsiz' } as Record<string, string>)[args.status];
      return {
        title: `${date}, ${g.name}: ${students.length} ta o'quvchi "${label}" deb belgilanadi (avvalgisi almashadi)`,
        details: students.map((s) => s.full_name),
        run: async () => check(await db().rpc('mark_attendance_bulk', {
          p_group_id: idOf(g), p_lesson_date: date, p_para: 1,
          p_records: students.map((s) => ({ student_id: s.id, status, note: null }))
        }))
      };
    }
    if (name === 'add_duty') {
      const date = checkDate(args.date);
      const { data, error } = await db().from('profiles').select('id, full_name')
        .eq('organization_id', orgId).eq('role', 'navbatchi').eq('is_active', true);
      if (error) throw error;
      const wanted = norm(args.person);
      if (!wanted) throw new Error('Navbatchi ismi aytilmadi');
      const found = (data ?? []).filter((p: any) => norm(p.full_name).includes(wanted));
      if (found.length !== 1) throw new Error(found.length ? `"${args.person}" ga bir nechta navbatchi mos keldi` : `"${args.person}" navbatchilar ichida topilmadi`);
      const weekly = args.weekly === true;
      return {
        title: `Navbatchilik: ${found[0].full_name}, ${weekly ? `${date} dagi hafta kuni, har hafta` : date}`,
        details: [],
        run: async () => {
          const { data: auth } = await db().auth.getUser();
          await dutyService.add(found[0].id, date, auth.user!.id, orgId, weekly);
        }
      };
    }
    const more = await buildMore(name, args, { orgId, find, pick, norm, checkDate });
    if (more) return more;
    throw new Error(`Noma'lum amal: ${name}`);
  };

  const steps: PlanStep[] = [];
  for (const a of actions) {
    try {
      steps.push(await build(a));
    } catch (e) {
      steps.push({ title: 'Bajarib bo\'lmaydi', details: [], error: e instanceof Error ? e.message : String(e) });
    }
  }
  return steps;
}

export async function runPlan(
  steps: PlanStep[], command: string, actions: AiAction[], orgId: string, secrets: string[] = []
): Promise<void> {
  // Tarixga yozilmasa, amal ham bajarilmaydi
  const { error } = await db().from('ai_actions_log').insert({ organization_id: orgId, command, actions });
  if (error) throw error;
  let done = 0;
  try {
    for (const s of steps) { await s.run!(secrets[done]); done++; }
  } catch (e: any) {
    throw new Error(`${done}/${steps.length} ta amal bajarildi, keyin xato: ${e?.message ?? e}`);
  } finally {
    invalidateStudentsCache();
    invalidateGroupsCache();
    invalidateDashboardCache();
    invalidateLocksCache();
  }
}
