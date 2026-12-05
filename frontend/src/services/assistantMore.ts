// AI yordamchining qo'shimcha amallari. Hammasi saytning o'z xizmatlari va ruxsatlari orqali ishlaydi.
import { db } from './supabase';
import { studentsService, invalidateStudentsCache } from './studentsService';
import { reportsService, invalidateReportsCache } from './reportsService';
import { usersService } from './usersService';
import { announcementsService } from './announcementsService';
import { dutyService, todayTashkent } from './dutyService';
import { exportStudentsToExcel } from '../utils/exportStudents';
import { exportExcel } from '../utils/export';

export interface Step {
  title: string;
  details: string[];
  error?: string;
  info?: boolean;
  danger?: boolean;
  /** Maxfiy qiymat (parol) shu qurilmada so'raladi, AI'ga yuborilmaydi */
  secret?: string;
  link?: string;
  run?: (secret?: string) => Promise<void>;
}
interface Group { id: string | null; name: string; course: number | null }
export interface Helpers {
  orgId: string;
  find: (name: string) => Group;
  pick: (g: Group, names: string[]) => Promise<{ id: string; full_name: string }[]>;
  norm: (s: string) => string;
  checkDate: (d: unknown) => string;
}

const PAGES: Record<string, [string, string]> = {
  dashboard: ['/admin', 'Bosh sahifa'], groups: ['/guruhlar', 'Guruhlar'], students: ['/oquvchilar', "O'quvchilar"],
  attendance: ['/davomat', 'Davomat'], quick_attendance: ['/davomat-belgilash', 'Davomat belgilash'],
  warnings: ['/ogohlantirishlar', 'Ogohlantirishlar'], reports: ['/hisobotlar', 'Hisobotlar'],
  duty: ['/navbatchilar', 'Navbatchilar jadvali'], users: ['/foydalanuvchilar', 'Foydalanuvchilar'], settings: ['/sozlamalar', 'Sozlamalar']
};
const ROLES: Record<string, string> = { group_leader: 'Guruh sardori', navbatchi: 'Navbatchi', manaviyatchi: "Ma'naviyatchi" };

const check = (res: { error: any }) => { if (res.error) throw res.error; };
const checkPassword = (p?: string) => {
  if (!p || p.length < 10 || p.length > 72) throw new Error("Parol 10 dan 72 belgigacha bo'lsin");
  return p;
};

export async function buildMore(name: string, args: Record<string, any>, h: Helpers): Promise<Step | null> {
  const { orgId, norm } = h;

  const findUser = async (person: unknown) => {
    const wanted = norm(String(person ?? ''));
    if (!wanted) throw new Error('Foydalanuvchi ismi aytilmadi');
    // Administratorlarga bu yerdan tegilmaydi
    const { data, error } = await db().from('profiles').select('id, full_name, role, is_active')
      .eq('organization_id', orgId).in('role', Object.keys(ROLES));
    if (error) throw error;
    const all = (data ?? []) as { id: string; full_name: string; role: string; is_active: boolean }[];
    const exact = all.filter((u) => norm(u.full_name) === wanted);
    const found = exact.length ? exact : all.filter((u) => norm(u.full_name).includes(wanted));
    if (found.length !== 1) throw new Error(found.length ? `"${person}" ga bir nechta foydalanuvchi mos keldi` : `"${person}" topilmadi`);
    return found[0];
  };

  if (name === 'open_page') {
    const page = PAGES[args.page];
    if (!page) throw new Error('Bunday sahifa yo\'q');
    return { info: true, title: `${page[1]} sahifasi`, details: [], link: page[0] };
  }

  if (name === 'update_student') {
    const g = h.find(args.group);
    const [s] = await h.pick(g, [String(args.name ?? '')]);
    const patch: Record<string, string> = {};
    if (args.new_name) patch.full_name = String(args.new_name).trim();
    if (args.phone) patch.phone = String(args.phone).trim();
    if (args.parent_phone) patch.parent_phone = String(args.parent_phone).trim();
    if (!Object.keys(patch).length) throw new Error("Nimani o'zgartirish aytilmadi");
    return {
      title: `${s.full_name} (${g.name}) ma'lumoti o'zgaradi`,
      details: Object.entries(patch).map(([k, v]) => `${({ full_name: 'Ism', phone: 'Telefon', parent_phone: 'Ota-ona telefoni' } as Record<string, string>)[k]}: ${v}`),
      run: async () => { check(await db().from('students').update(patch).eq('id', s.id)); invalidateStudentsCache(); }
    };
  }

  if (name === 'delete_students') {
    const g = h.find(args.group);
    const students = await h.pick(g, args.names ?? []);
    if (!students.length) throw new Error('Ism aytilmadi');
    const ids = students.map((s) => s.id);
    const { count, error } = await db().from('attendance').select('id', { count: 'exact', head: true }).in('student_id', ids);
    if (error) throw error;
    if (count) throw new Error("Davomat tarixi bor o'quvchini o'chirib bo'lmaydi. \"Nofaol qil\" deb buyuring.");
    return {
      danger: true,
      title: `${students.length} ta o'quvchi butunlay o'chiriladi (${g.name})`,
      details: students.map((s) => s.full_name),
      run: async () => { check(await db().from('students').delete().in('id', ids)); }
    };
  }

  if (name === 'delete_group') {
    const g = h.find(args.group);
    if (!g.id) throw new Error('Guruh hali yaratilmagan');
    const { count, error } = await db().from('students').select('id', { count: 'exact', head: true }).eq('group_id', g.id);
    if (error) throw error;
    if (count) throw new Error(`${g.name} guruhida ${count} ta o'quvchi bor. Avval ularni boshqa guruhga o'tkazing.`);
    return {
      danger: true, title: `${g.name} guruhi butunlay o'chiriladi`, details: [],
      run: async () => { check(await db().from('groups').delete().eq('id', g.id!)); }
    };
  }

  if (name === 'remove_duty') {
    const date = h.checkDate(args.date);
    const wanted = norm(String(args.person ?? ''));
    const rows = (await dutyService.list(date.slice(0, 7), orgId))
      .filter((r) => r.duty_date === date && (!wanted || norm(r.name ?? '').includes(wanted)));
    if (rows.length !== 1) throw new Error(rows.length ? 'Bir nechta navbatchi bor, ismini ayting' : 'Bunday navbatchilik topilmadi');
    const row = rows[0];
    return {
      danger: true,
      title: `Navbatchilik o'chiriladi: ${row.name}, ${date}${row.source === 'weekly' ? ' (haftalik jadval, HAR HAFTA uchun o\'chadi)' : ''}`,
      details: [],
      run: () => dutyService.remove(row)
    };
  }

  if (name === 'create_announcement') {
    const title = String(args.title ?? '').trim(), body = String(args.body ?? '').trim();
    if (!title || !body) throw new Error("E'lon sarlavhasi va matni kerak");
    return {
      title: `E'lon joylanadi: ${title}`, details: [body],
      run: async () => {
        const { data } = await db().auth.getUser();
        await announcementsService.create(data.user!.id, { title, body, files: [] } as any, orgId);
      }
    };
  }

  if (name === 'delete_announcement') {
    const wanted = norm(String(args.title ?? ''));
    if (!wanted) throw new Error("E'lon sarlavhasi aytilmadi");
    const found = (await announcementsService.list(orgId)).filter((a) => norm(a.title).includes(wanted));
    if (found.length !== 1) throw new Error(found.length ? "Bir nechta e'lon mos keldi, to'liq sarlavhani yozing" : "E'lon topilmadi");
    return { danger: true, title: `E'lon o'chiriladi: ${found[0].title}`, details: [found[0].body], run: () => announcementsService.remove(found[0]) };
  }

  if (name === 'create_user') {
    const role = String(args.role ?? '');
    if (!ROLES[role]) throw new Error("Rol: navbatchi, ma'naviyatchi yoki guruh sardori");
    const full_name = String(args.full_name ?? '').trim(), email = String(args.email ?? '').trim();
    if (full_name.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) throw new Error("To'liq ism va to'g'ri email kerak");
    const group = role === 'group_leader' && args.group ? h.find(args.group) : null;
    // Server yangi hisobni sizning texnikumingizga ochadi
    const { data: auth } = await db().auth.getUser();
    const { data: me, error } = await db().from('profiles').select('organization_id').eq('id', auth.user!.id).single();
    if (error) throw error;
    if (me.organization_id !== orgId) throw new Error("Foydalanuvchi yaratish uchun o'z texnikumingizni tanlang");
    return {
      title: `Yangi foydalanuvchi: ${full_name} (${ROLES[role]}), ${email}${group ? `, ${group.name}` : ''}`,
      details: [],
      secret: 'Yangi parol (kamida 10 belgi)',
      run: async (secret) => {
        const password = checkPassword(secret);
        if (role === 'group_leader') {
          await usersService.create({ role, email, password, full_name, group_id: group?.id ?? null } as any);
        } else {
          await usersService.createStaff({ role: role as 'navbatchi', email, password, full_name, phone: '', job_title: '' });
        }
      }
    };
  }

  if (name === 'set_user_active') {
    const u = await findUser(args.person);
    const active = args.active === true;
    return {
      danger: !active,
      title: `${u.full_name} (${ROLES[u.role]}) ${active ? 'faollashtiriladi' : 'bloklanadi'}`, details: [],
      run: () => usersService.update(u.id, { is_active: active })
    };
  }

  if (name === 'update_user') {
    const u = await findUser(args.person);
    const patch: { full_name?: string; phone?: string } = {};
    if (args.new_name) patch.full_name = String(args.new_name).trim();
    if (args.phone) patch.phone = String(args.phone).trim();
    if (!Object.keys(patch).length) throw new Error("Nimani o'zgartirish aytilmadi");
    return { title: `${u.full_name} ma'lumoti o'zgaradi`, details: Object.values(patch), run: () => usersService.update(u.id, patch) };
  }

  if (name === 'reset_password') {
    const u = await findUser(args.person);
    return {
      danger: true, title: `${u.full_name} (${ROLES[u.role]}) paroli almashtiriladi`, details: [],
      secret: 'Yangi parol (kamida 10 belgi)',
      run: (secret) => usersService.resetPassword(u.id, checkPassword(secret))
    };
  }

  if (name === 'assign_group_leader') {
    const u = await findUser(args.person);
    if (u.role !== 'group_leader') throw new Error(`${u.full_name} guruh sardori emas`);
    const g = h.find(args.group);
    return {
      title: `${u.full_name} ${g.name} guruhiga sardor qilinadi`, details: [],
      run: async () => {
        if (!g.id) throw new Error('Guruh hali yaratilmagan');
        await usersService.update(u.id, { group_id: g.id });
      }
    };
  }

  if (name === 'export_students') {
    const g = args.group ? h.find(args.group) : null;
    const students = await studentsService.list(g?.id ?? undefined, true, orgId);
    return {
      title: `Excel yuklab olinadi: ${g?.name ?? 'barcha guruhlar'}, ${students.length} ta o'quvchi`, details: [],
      run: async () => exportStudentsToExcel(students, g?.name ?? 'Barcha guruhlar')
    };
  }

  if (name === 'export_report') {
    const date = args.date ? h.checkDate(args.date) : todayTashkent();
    const period = ['weekly', 'monthly', 'yearly'].includes(args.period) ? args.period : 'daily';
    const g = args.group ? h.find(args.group) : null;
    const byStudent = args.by === 'student' || !!g;
    invalidateReportsCache();
    const rows: any[] = await reportsService.get({ period, date, groupBy: byStudent ? 'student' : 'group', groupId: g?.id ?? undefined } as any, orgId);
    return {
      title: `Excel hisobot yuklab olinadi: ${date}, ${({ daily: 'kunlik', weekly: 'haftalik', monthly: 'oylik', yearly: 'yillik' } as Record<string, string>)[period]}`,
      details: [],
      run: async () => exportExcel(`hisobot-${date}`, `Davomat hisoboti ${date}`,
        [byStudent ? 'F.I.Sh' : 'Guruh', 'Keldi', 'Sababli', 'Sababsiz', 'Qochgan'],
        rows.map((r) => [r.label, r.present, r.excused, r.unexcused, r.skipped]))
    };
  }

  return null;
}
