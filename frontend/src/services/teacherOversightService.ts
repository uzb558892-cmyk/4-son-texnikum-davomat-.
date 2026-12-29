import { db } from './supabase';
import { todayTashkent } from './dutyService';

export type KioskMode = 'students' | 'teachers';

export interface TeacherFaceRecord {
  id: string;
  organization_id: string | null;
  full_name: string;
  face_token: string;
  descriptors?: number[][];
  rating: number;
  created_at: string;
}

export interface TeacherLessonSchedule {
  id: string;
  organization_id: string | null;
  lesson_date: string;
  para: number;
  group_name: string;
  subject: string;
  teacher_id: string;
  teacher_name: string;
  status: 'pending' | 'completed' | 'missed';
  verified_at?: string;
  verified_by?: string;
}

export interface AcademicAlert {
  id: string;
  organization_id: string | null;
  lesson_date: string;
  para: number;
  recipient: 'O‘quv bo‘limi';
  message: string;
  created_at: string;
}

const STORAGE_TEACHERS = 'texnikum_teachers_face_v1';
const STORAGE_SCHEDULES = 'texnikum_teacher_schedules_v1';
const STORAGE_ALERTS = 'texnikum_academic_alerts_v1';

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage quota errors
  }
}

export const teacherOversightService = {
  listTeachers(orgId?: string | null): TeacherFaceRecord[] {
    const list = readJson<TeacherFaceRecord[]>(STORAGE_TEACHERS, []);
    if (!orgId) return list;
    return list.filter((t) => !t.organization_id || t.organization_id === orgId);
  },

  enrollTeacher(params: {
    fullName: string;
    faceToken: string;
    descriptors?: number[][];
    orgId?: string | null;
  }): TeacherFaceRecord {
    const fullName = params.fullName.trim();
    const faceToken = params.faceToken.trim();
    if (!fullName || !faceToken) {
      throw new Error("O'qituvchi F.I.Sh. va Face ID tokeni kiritilishi shart.");
    }

    const list = readJson<TeacherFaceRecord[]>(STORAGE_TEACHERS, []);
    const existingIdx = list.findIndex((t) => t.face_token.toLowerCase() === faceToken.toLowerCase());
    const now = new Date().toISOString();

    if (existingIdx >= 0) {
      const updated: TeacherFaceRecord = {
        ...list[existingIdx],
        full_name: fullName,
        organization_id: params.orgId ?? list[existingIdx].organization_id ?? null,
        descriptors: params.descriptors?.length ? params.descriptors : list[existingIdx].descriptors,
      };
      list[existingIdx] = updated;
      writeJson(STORAGE_TEACHERS, list);
      return updated;
    }

    const created: TeacherFaceRecord = {
      id: `tch_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      organization_id: params.orgId ?? null,
      full_name: fullName,
      face_token: faceToken,
      descriptors: params.descriptors ?? [],
      rating: 0,
      created_at: now,
    };
    list.unshift(created);
    writeJson(STORAGE_TEACHERS, list);
    return created;
  },

  addLessonSchedule(params: {
    lessonDate?: string;
    para: number;
    groupName: string;
    subject: string;
    teacherId: string;
    orgId?: string | null;
  }): TeacherLessonSchedule {
    const teachers = readJson<TeacherFaceRecord[]>(STORAGE_TEACHERS, []);
    const teacher = teachers.find((t) => t.id === params.teacherId || t.face_token === params.teacherId);
    if (!teacher) {
      throw new Error("Tanlangan o'qituvchi topilmadi.");
    }

    const schedules = readJson<TeacherLessonSchedule[]>(STORAGE_SCHEDULES, []);
    const item: TeacherLessonSchedule = {
      id: `sch_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      organization_id: params.orgId ?? teacher.organization_id ?? null,
      lesson_date: params.lessonDate || todayTashkent(),
      para: params.para,
      group_name: params.groupName.trim(),
      subject: params.subject.trim(),
      teacher_id: teacher.id,
      teacher_name: teacher.full_name,
      status: 'pending',
    };
    schedules.push(item);
    writeJson(STORAGE_SCHEDULES, schedules);
    return item;
  },

  listSchedules(dateStr?: string, orgId?: string | null): TeacherLessonSchedule[] {
    const targetDate = dateStr || todayTashkent();
    return readJson<TeacherLessonSchedule[]>(STORAGE_SCHEDULES, []).filter(
      (s) => s.lesson_date === targetDate && (!orgId || !s.organization_id || s.organization_id === orgId)
    );
  },

  async verifyTeacherFace(params: {
    faceTokenOrName: string;
    para: number;
    verifiedBy?: string;
    orgId?: string | null;
  }): Promise<{ ok: boolean; message: string; rating?: number }> {
    const query = params.faceTokenOrName.trim().toLowerCase();
    if (!query) {
      return { ok: false, message: "O'qituvchi Face ID tokeni yoki ismi bo'sh." };
    }

    const teachers = readJson<TeacherFaceRecord[]>(STORAGE_TEACHERS, []);
    const tIdx = teachers.findIndex(
      (t) =>
        t.face_token.toLowerCase() === query ||
        t.full_name.toLowerCase().includes(query) ||
        t.id.toLowerCase() === query
    );

    if (tIdx < 0) {
      return { ok: false, message: `Face ID bazasida o'qituvchi topilmadi: ${params.faceTokenOrName}` };
    }

    const teacher = teachers[tIdx];
    const day = todayTashkent();
    const nowIso = new Date().toISOString();
    const schedules = readJson<TeacherLessonSchedule[]>(STORAGE_SCHEDULES, []);

    const schIdx = schedules.findIndex(
      (s) => s.lesson_date === day && s.para === params.para && s.teacher_id === teacher.id
    );

    if (schIdx < 0) {
      // Agar shu para uchun jadval yozuvi kiritilmagan bo'lsa, darhol o'tilgan dars sifatida qayd etamiz
      const newRating = (teacher.rating || 0) + 5;
      teachers[tIdx] = { ...teacher, rating: newRating };
      writeJson(STORAGE_TEACHERS, teachers);

      schedules.push({
        id: `sch_${Date.now()}`,
        organization_id: params.orgId ?? teacher.organization_id ?? null,
        lesson_date: day,
        para: params.para,
        group_name: 'Umumiy',
        subject: 'Dars tasdiqlandi',
        teacher_id: teacher.id,
        teacher_name: teacher.full_name,
        status: 'completed',
        verified_at: nowIso,
        verified_by: params.verifiedBy || 'FaceKiosk',
      });
      writeJson(STORAGE_SCHEDULES, schedules);

      return {
        ok: true,
        rating: newRating,
        message: `Dars o'tdi: ${teacher.full_name} (${params.para}-para). Reyting: ${newRating} ball`,
      };
    }

    if (schedules[schIdx].status === 'completed') {
      return {
        ok: true,
        rating: teacher.rating,
        message: `${teacher.full_name} uchun ${params.para}-para allaqachon 'dars o'tdi' deb tasdiqlangan.`,
      };
    }

    schedules[schIdx] = {
      ...schedules[schIdx],
      status: 'completed',
      verified_at: nowIso,
      verified_by: params.verifiedBy || 'FaceKiosk',
    };
    const newRating = (teacher.rating || 0) + 5;
    teachers[tIdx] = { ...teacher, rating: newRating };

    writeJson(STORAGE_SCHEDULES, schedules);
    writeJson(STORAGE_TEACHERS, teachers);

    try {
      await db().from('attendance').upsert(
        {
          lesson_date: day,
          para: params.para,
          status: 'present',
          note: `Teacher Face ID: ${teacher.full_name} (${schedules[schIdx].group_name} - ${schedules[schIdx].subject})`,
        },
        { onConflict: 'id' }
      );
    } catch {
      // Lokal holat saqlangan
    }

    return {
      ok: true,
      rating: newRating,
      message: `Dars o'tdi: ${teacher.full_name} — ${schedules[schIdx].group_name} (${schedules[schIdx].subject}), ${params.para}-para. Reyting: ${newRating} ball`,
    };
  },

  checkUnverifiedAfterPara(params: {
    lessonDate?: string;
    para?: number;
    orgId?: string | null;
  }): AcademicAlert[] {
    const day = params.lessonDate || todayTashkent();
    const targetPara = params.para ?? 2;
    const nowIso = new Date().toISOString();

    const schedules = readJson<TeacherLessonSchedule[]>(STORAGE_SCHEDULES, []);
    const teachers = readJson<TeacherFaceRecord[]>(STORAGE_TEACHERS, []);
    const alerts = readJson<AcademicAlert[]>(STORAGE_ALERTS, []);

    const newlyCreated: AcademicAlert[] = [];

    for (let i = 0; i < schedules.length; i++) {
      const s = schedules[i];
      if (s.lesson_date === day && s.para === targetPara && s.status === 'pending') {
        schedules[i] = { ...s, status: 'missed' };

        const tIdx = teachers.findIndex((t) => t.id === s.teacher_id);
        let ratingText = '';
        if (tIdx >= 0) {
          const updatedRating = (teachers[tIdx].rating || 0) - 3;
          teachers[tIdx] = { ...teachers[tIdx], rating: updatedRating };
          ratingText = ` Reyting: ${updatedRating} ball.`;
        }

        const alertItem: AcademicAlert = {
          id: `al_${Date.now()}_${i}`,
          organization_id: params.orgId ?? s.organization_id ?? null,
          lesson_date: day,
          para: targetPara,
          recipient: 'O‘quv bo‘limi',
          message: `O'quv bo'limiga ogohlantirish: ${day}, ${targetPara}-para yakunlandi. ${s.teacher_name} (${s.group_name} — ${s.subject}) darsini Face ID orqali tasdiqlamadi.${ratingText}`,
          created_at: nowIso,
        };
        alerts.unshift(alertItem);
        newlyCreated.push(alertItem);
      }
    }

    writeJson(STORAGE_SCHEDULES, schedules);
    writeJson(STORAGE_TEACHERS, teachers);
    writeJson(STORAGE_ALERTS, alerts);

    return alerts.filter((a) => a.lesson_date === day && (!params.orgId || !a.organization_id || a.organization_id === params.orgId));
  },

  listAlerts(dateStr?: string, orgId?: string | null): AcademicAlert[] {
    const day = dateStr || todayTashkent();
    return readJson<AcademicAlert[]>(STORAGE_ALERTS, []).filter(
      (a) => a.lesson_date === day && (!orgId || !a.organization_id || a.organization_id === orgId)
    );
  },

  buildDailyReportText(dateStr?: string, orgId?: string | null): string {
    const day = dateStr || todayTashkent();
    const schedules = this.listSchedules(day, orgId);
    const teachers = this.listTeachers(orgId).sort((a, b) => (b.rating || 0) - (a.rating || 0));
    const alerts = this.listAlerts(day, orgId);

    const completed = schedules.filter((s) => s.status === 'completed').length;
    const unverified = schedules.filter((s) => s.status !== 'completed').length;

    const lines: string[] = [
      `KUNLIK NAZORAT HISOBOTI (${day})`,
      `Jami rejalashtirilgan darslar: ${schedules.length}`,
      `Dars o'tdi (tasdiqlangan): ${completed}`,
      `Tasdiqlanmagan / qolib ketgan: ${unverified}`,
      `O'quv bo'limi ogohlantirishlari: ${alerts.length}`,
      '',
      '--- Darslar holati ---',
    ];

    if (schedules.length === 0) {
      lines.push("Bugungi sana uchun dars jadvali kiritilmagan.");
    } else {
      for (const s of schedules) {
        const holat =
          s.status === 'completed'
            ? "Dars o'tdi (tasdiqlandi)"
            : s.status === 'missed'
            ? "Tasdiqlanmadi (ogohlantirish yuborildi)"
            : 'Kutilmoqda';
        lines.push(`${s.para}-para | ${s.group_name} | ${s.subject} | ${s.teacher_name} -> ${holat}`);
      }
    }

    lines.push('', "--- O'qituvchilar reytingi ---");
    if (teachers.length === 0) {
      lines.push("Ro'yxatga olingan o'qituvchilar yo'q.");
    } else {
      teachers.forEach((t, idx) => {
        lines.push(`${idx + 1}. ${t.full_name} (${t.face_token}) — ${t.rating || 0} ball`);
      });
    }

    return lines.join('\n');
  },
};
