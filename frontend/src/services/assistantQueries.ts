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
    case 'at_risk': {
        invalidateReportsCache();
        const [warnList, studentRows] = await Promise.all([
          warningsService.list(groupId, orgId) as Promise<any[]>,
          reportsService.get({ period: period === "daily" ? "monthly" : period, date, groupBy: "student", groupId } as any, orgId) as Promise<any[]>,
        ]);
        const byStudent = new Map<string, { label: string; group: string; hours: number; unexcused: number; skipped: number; total: number }>();
        for (const w of warnList ?? []) {
          const key = String(w.student_id ?? `${w.student_name}__${w.group_name}`);
          const hours = Number(w.unexcused_hours ?? 0);
          byStudent.set(key, {
            label: w.student_name ?? "Noma'lum",
            group: w.group_name ?? "—",
            hours,
            unexcused: 0,
            skipped: 0,
            total: 0,
          });
        }
        for (const r of studentRows ?? []) {
          const unexcused = Number(r.unexcused ?? 0);
          const skipped = Number(r.skipped ?? 0);
          const excused = Number(r.excused ?? 0);
          const present = Number(r.present ?? 0);
          const missed = unexcused + skipped + excused;
          const total = present + missed;
          const riskScore = unexcused * 2 + skipped * 2 + missed;
          if (riskScore <= 0) continue;
          const key = String(r.student_id ?? `${r.label}__${r.sub}`);
          const prev = byStudent.get(key);
          if (prev) {
            prev.unexcused = Math.max(prev.unexcused, unexcused);
            prev.skipped = Math.max(prev.skipped, skipped);
            prev.total = Math.max(prev.total, total);
          } else {
            byStudent.set(key, {
              label: r.label ?? "Noma'lum",
              group: r.sub ?? "—",
              hours: 0,
              unexcused,
              skipped,
              total,
            });
          }
        }
        const ranked = [...byStudent.values()]
          .map((item) => {
            const pct = item.total > 0 ? Math.round(((item.total - (item.unexcused + item.skipped)) / item.total) * 100) : null;
            const score = item.hours * 3 + item.unexcused * 2 + item.skipped * 2;
            const level = item.hours >= 16 || item.unexcused >= 6 || item.skipped >= 4 ? "YUQORI XAVF" : "O'RTA XAVF";
            return { ...item, pct, score, level };
          })
          .filter((item) => item.score > 0)
          .sort((a, b) => b.score - a.score)
          .slice(0, 12);

        return {
          title: `Xavf guruhidagi o'quvchilar${where}: ${ranked.length} ta`,
          details: ranked.length
            ? ranked.map((x) => {
                const cleanParts: string[] = [];
                if (x.hours > 0) cleanParts.push(`Ogohlantirish: ${x.hours} soat`);
                if (x.unexcused > 0) cleanParts.push(`Sababsiz: ${x.unexcused} ta`);
                if (x.skipped > 0) cleanParts.push(`Darsdan qochgan: ${x.skipped} ta`);
                if (x.pct !== null) cleanParts.push(`Davomat: ${x.pct}%`);
                const levelLabel = x.level === "YUQORI XAVF" ? "Yuqori xavf" : "O'rta xavf";
                const summary = cleanParts.length ? cleanParts.join(" · ") : "Ko'rsatkich aniqlangan";
                return `${x.label} (${x.group}) — ${summary} [${levelLabel}]`;
              })
            : ["Xavf guruhiga kiruvchi o'quvchilar topilmadi"]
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
