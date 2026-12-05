// AI yordamchining savollarga javoblari. Natija faqat ekranda ko'rsatiladi, AI'ga yuborilmaydi.
import { db } from './supabase';
import { dashboardService } from './dashboardService';
import { reportsService, invalidateReportsCache } from './reportsService';
import { warningsService } from './warningsService';
import { dutyService } from './dutyService';
import { studentsService } from './studentsService';
import { announcementsService } from './announcementsService';

export interface Answer { title: string; details: string[] }
interface Group { id: string | null; name: string; course: number | null }

export async function answerQuestion(
  args: Record<string, any>, orgId: string, date: string, group: Group | null, groups: Group[]
): Promise<Answer> {
  if (group && !group.id) throw new Error(`"${group.name}" guruhi hali yaratilmagan`);
  const groupId = group?.id ?? undefined;
  const where = group ? `, ${group.name}` : '';
  const period = ['weekly', 'monthly', 'yearly'].includes(args.period) ? args.period : 'daily';
  const periodName = ({ daily: date, weekly: `${date} haftasi`, monthly: `${date.slice(0, 7)} oyi`, yearly: `${date.slice(0, 4)}-yil` } as Record<string, string>)[period];

  switch (args.kind) {
    case 'summary': {
      const s: any = await dashboardService.stats(date, groupId, true, orgId);
      return {
        title: `${date}${where}: ${s.students} o'quvchidan ${s.present} tasi keldi`,
        details: [`Davomat: ${s.students ? Math.round(s.present * 100 / s.students) : 0}%`, `Sababli: ${s.excused}`, `Sababsiz: ${s.unexcused}`, `Darsdan qochgan: ${s.skipped}`]
      };
    }
    case 'not_marked': {
      const s: any = await dashboardService.stats(date, groupId, true, orgId);
      const list = (s.groupsToday ?? []).filter((g: any) => g.total > 0 && !(g.present + g.excused + g.unexcused + g.skipped));
      return { title: `${date}: davomat olinmagan guruhlar: ${list.length} ta`, details: list.map((g: any) => g.group_name) };
    }
    case 'absentees':
    case 'groups_report': {
      invalidateReportsCache();
      const byStudent = args.kind === 'absentees';
      const rows: any[] = await reportsService.get({ period, date, groupBy: byStudent ? 'student' : 'group', groupId } as any, orgId);
      const missed = (r: any) => r.excused + r.unexcused + r.skipped;
      const pct = (r: any) => { const t = r.present + missed(r); return t ? Math.round(r.present * 100 / t) : 0; };
      const list = (byStudent ? rows.filter((r) => missed(r) > 0) : rows).sort((a, b) => byStudent ? missed(b) - missed(a) : pct(a) - pct(b));
      return {
        title: byStudent ? `${periodName}${where}: kelmaganlar ${list.length} ta${list.length > 10 ? ' (birinchi 10 tasi)' : ''}` : `${periodName}${where}: guruhlar hisoboti (past foiz birinchi)`,
        details: (byStudent ? list.slice(0, 10) : list).map((r) => byStudent
          ? `${r.label} (${r.sub}): sababsiz ${r.unexcused}, sababli ${r.excused}, qochgan ${r.skipped}`
          : `${r.label}: ${pct(r)}% (keldi ${r.present}, kelmadi ${missed(r)})`)
      };
    }
    case 'who_marked': {
      const { data, error } = await db().rpc('get_attendance_markers', { p_from: date, p_to: date, p_group_id: groupId ?? null });
      if (error) throw error;
      const lines = new Set<string>();
      for (const r of (data ?? []) as any[]) {
        const g = groups.find((x) => x.id === r.group_id);
        if (g) lines.add(`${g.name}: ${r.marker_name} (${r.marker_role})`);
      }
      return { title: `${date}${where}: davomatni kim olgan`, details: lines.size ? [...lines].sort() : ['Davomat olinmagan'] };
    }
    case 'warnings': {
      const list: any[] = await warningsService.list(groupId, orgId);
      return {
        title: `Ogohlantirishdagi o'quvchilar${where}: ${list.length} ta`,
        details: list.map((w) => `${w.student_name} (${w.group_name}): ${w.unexcused_hours} soat`)
      };
    }
    case 'groups': {
      const { data, error } = await db().from('groups_overview').select('name, course, student_count').eq('organization_id', orgId).order('name');
      if (error) throw error;
      return {
        title: `Guruhlar: ${data?.length ?? 0} ta`,
        details: (data ?? []).map((g: any) => `${g.name}: ${g.course ?? '—'}-kurs, ${g.student_count} o'quvchi`)
      };
    }
    case 'find_student': {
      const name = String(args.name ?? '').replace(/[%_]/g, '').trim();
      if (name.length < 2) throw new Error("O'quvchi ismi aytilmadi");
      const { data, error } = await db().from('students_overview').select('full_name, group_name, phone, parent_phone, is_active')
        .eq('organization_id', orgId).ilike('full_name', `%${name}%`).limit(30);
      if (error) throw error;
      return {
        title: `Topildi: ${data?.length ?? 0} ta`,
        details: (data ?? []).map((s: any) =>
          `${s.full_name}, ${s.group_name}${s.is_active ? '' : ' (nofaol)'}, tel: ${s.phone ?? '—'}, ota-ona: ${s.parent_phone ?? '—'}`)
      };
    }
    case 'duty': {
      const rows = (await dutyService.list(date.slice(0, 7), orgId)).filter((r) => r.duty_date === date);
      return { title: `${date} navbatchilari: ${rows.length} ta`, details: rows.map((r) => r.name ?? "Noma'lum") };
    }
    case 'parent_codes': {
      if (!groupId) throw new Error('Qaysi guruhning ota-ona kodlari kerakligini ayting');
      const rows = await studentsService.parentCodes(groupId);
      return { title: `Ota-ona kodlari${where}: ${rows.length} ta`, details: rows.map((r) => `${r.full_name}: ${r.parent_code}`) };
    }
    case 'users': {
      const { data, error } = await db().from('profiles').select('full_name, role, is_active')
        .eq('organization_id', orgId).order('role').order('full_name');
      if (error) throw error;
      return {
        title: `Foydalanuvchilar: ${data?.length ?? 0} ta`,
        details: (data ?? []).map((u: any) => `${u.full_name} (${u.role})${u.is_active ? '' : ', bloklangan'}`)
      };
    }
    case 'announcements': {
      const rows = await announcementsService.list(orgId);
      return { title: `E'lonlar: ${rows.length} ta`, details: rows.map((a) => `${a.created_at.slice(0, 10)}: ${a.title}`) };
    }
    default:
      throw new Error('Bu savolga hali javob bera olmayman');
  }
}
