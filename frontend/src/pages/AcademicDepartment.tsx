import { useCallback, useEffect, useState } from 'react';
import { useOrganization } from '../context/OrganizationContext';
import PageHeader from '../components/PageHeader';
import Button from '../components/Button';
import { Input, Select } from '../components/Fields';
import { todayTashkent } from '../services/dutyService';
import {
  runAutomaticParaCheckIfDue,
  teacherOversightService,
  type AcademicAlert,
} from '../services/teacherOversightService';

export default function AcademicDepartment() {
  const { activeOrganizationId } = useOrganization();
  const [date, setDate] = useState(todayTashkent());
  const [para, setPara] = useState(2);
  const [alerts, setAlerts] = useState<AcademicAlert[]>(() =>
    teacherOversightService.listAlerts(todayTashkent(), activeOrganizationId)
  );
  const [reportText, setReportText] = useState<string>(() =>
    teacherOversightService.buildDailyReportText(todayTashkent(), activeOrganizationId)
  );

  const refreshState = useCallback(() => {
    setAlerts(teacherOversightService.listAlerts(date, activeOrganizationId));
    setReportText(teacherOversightService.buildDailyReportText(date, activeOrganizationId));
  }, [date, activeOrganizationId]);

  useEffect(() => {
    const autoAlerts = runAutomaticParaCheckIfDue(activeOrganizationId);
    setAlerts(autoAlerts);
    setReportText(teacherOversightService.buildDailyReportText(date, activeOrganizationId));

    const interval = window.setInterval(() => {
      const updated = runAutomaticParaCheckIfDue(activeOrganizationId);
      setAlerts(updated);
      setReportText(teacherOversightService.buildDailyReportText(date, activeOrganizationId));
    }, 60_000);

    return () => window.clearInterval(interval);
  }, [activeOrganizationId, date]);

  function handleCheckNow() {
    const updated = teacherOversightService.checkUnverifiedAfterPara({
      lessonDate: date,
      para,
      orgId: activeOrganizationId,
    });
    setAlerts(updated);
    setReportText(teacherOversightService.buildDailyReportText(date, activeOrganizationId));
  }

  const missedLessons = teacherOversightService
    .listSchedules(date, activeOrganizationId)
    .filter((s) => s.status === 'missed');

  return (
    <div className="space-y-4">
      <PageHeader
        title="O'quv bo'limi"
        subtitle="Har para yakunida avtomatik tekshiruv, darsda bo'lmagan o'qituvchilar va kunlik hisobot"
      />

      <div className="flex flex-wrap items-center gap-3 rounded-2xl border bg-white p-4 shadow-sm">
        <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="w-auto" />
        <Select value={String(para)} onChange={(e) => setPara(Number(e.target.value))} className="w-auto">
          <option value="1">1-para</option>
          <option value="2">2-para</option>
          <option value="3">3-para</option>
          <option value="4">4-para</option>
        </Select>
        <Button type="button" onClick={handleCheckNow}>Hozir tekshirish</Button>
        <Button type="button" onClick={refreshState}>Yangilash</Button>
      </div>

      <div className="rounded-2xl border bg-white p-4 shadow-sm">
        <h2 className="text-base font-bold text-slate-900">
          Darsda bo‘lmagan o‘qituvchilar ({missedLessons.length})
        </h2>
        {missedLessons.length === 0 ? (
          <p className="mt-2 text-sm text-slate-500">Hozircha tasdiqlanmagan / qolib ketgan darslar yo‘q.</p>
        ) : (
          <div className="mt-3 space-y-2">
            {missedLessons.map((m) => (
              <div key={m.id} className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-950">
                <span className="font-bold">{m.para}-para</span> • <span className="font-semibold">{m.teacher_name}</span> — {m.group_name} ({m.subject})
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="rounded-2xl border bg-white p-4 shadow-sm">
        <h2 className="text-base font-bold text-slate-900">O‘quv bo‘limiga tushgan ogohlantirishlar ({alerts.length})</h2>
        {alerts.length === 0 ? (
          <p className="mt-2 text-sm text-slate-500">Ogohlantirishlar hali shakllanmagan.</p>
        ) : (
          <div className="mt-3 space-y-2">
            {alerts.map((a) => (
              <div key={a.id} className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm font-medium text-amber-950">
                {a.message}
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="rounded-2xl border bg-white p-4 shadow-sm">
        <h2 className="mb-2 text-base font-bold text-slate-900">Kunlik nazorat hisoboti</h2>
        <pre className="overflow-x-auto rounded-xl bg-slate-900 p-3 text-xs text-slate-100 whitespace-pre-wrap">
          {reportText}
        </pre>
      </div>
    </div>
  );
}
