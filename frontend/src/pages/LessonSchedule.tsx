import { useMemo, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useOrganization } from '../context/OrganizationContext';
import PageHeader from '../components/PageHeader';
import Button from '../components/Button';
import { Input, Select } from '../components/Fields';
import { todayTashkent } from '../services/dutyService';
import {
  getParaTimes,
  parseScheduleCsvOrText,
  saveParaTimes,
  teacherOversightService,
  type ParaTimeSlot,
} from '../services/teacherOversightService';

export default function LessonSchedule() {
  const { user } = useAuth();
  const { activeOrganizationId } = useOrganization();
  const [selectedDate, setSelectedDate] = useState(todayTashkent());
  const [filterPara, setFilterPara] = useState<string>('all');
  const [filterQuery, setFilterQuery] = useState('');
  const [paraTimes, setParaTimes] = useState<ParaTimeSlot[]>(() => getParaTimes());
  const [tick, setTick] = useState(0);
  const [statusMsg, setStatusMsg] = useState('');

  // Qo'lda 1 ta dars qo'shish
  const teachers = teacherOversightService.listTeachers(activeOrganizationId);
  const [teacherId, setTeacherId] = useState('');
  const [paraNum, setParaNum] = useState(1);
  const [groupName, setGroupName] = useState('');
  const [subject, setSubject] = useState('');

  const schedules = useMemo(() => {
    void tick;
    return teacherOversightService.listSchedules(selectedDate, activeOrganizationId).filter((s) => {
      if (filterPara !== 'all' && String(s.para) !== filterPara) return false;
      if (!filterQuery.trim()) return true;
      const q = filterQuery.toLowerCase();
      return (
        s.teacher_name.toLowerCase().includes(q) ||
        s.group_name.toLowerCase().includes(q) ||
        s.subject.toLowerCase().includes(q)
      );
    });
  }, [selectedDate, activeOrganizationId, filterPara, filterQuery, tick]);

  const canManage =
    user?.role === 'admin' ||
    user?.role === 'direktor' ||
    user?.role === 'manaviyatchi' ||
    user?.role === 'davomatchi_plus' ||
    user?.role === 'navbatchi';

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const lower = file.name.toLowerCase();
      if (lower.endsWith('.csv') || lower.endsWith('.txt')) {
        const text = await file.text();
        const added = parseScheduleCsvOrText(text, activeOrganizationId);
        setTick((n) => n + 1);
        setStatusMsg(`${added.length} ta dars jadvali yuklandi (${file.name}).`);
      } else {
        // .xlsx / .xls ni dinamik xlsx kutubxonasi bo'lsa o'qish, bo'lmasa matn/CSV sifatida o'qish
        const buf = await file.arrayBuffer();
        let parsedRows: string[][] = [];
        try {
          const xlsxMod = await import('xlsx');
          const wb = xlsxMod.read(buf, { type: 'array' });
          const firstSheet = wb.SheetNames[0];
          const ws = wb.Sheets[firstSheet];
          parsedRows = xlsxMod.utils.sheet_to_json<string[]>(ws, { header: 1 });
        } catch {
          const decoder = new TextDecoder('utf-8', { fatal: false });
          const fallbackText = decoder.decode(buf);
          const added = parseScheduleCsvOrText(fallbackText, activeOrganizationId);
          setTick((n) => n + 1);
          setStatusMsg(`${added.length} ta satr yuklandi. To'liq .xlsx uchun 'npm i xlsx' o'rnating yoki .csv yuklang.`);
          return;
        }
        const csvLines = parsedRows
          .filter((r) => Array.isArray(r) && r.some((cell) => String(cell ?? '').trim() !== ''))
          .map((r) => r.map((cell) => String(cell ?? '').trim()).join(','));
        const added = parseScheduleCsvOrText(csvLines.join('\n'), activeOrganizationId);
        setTick((n) => n + 1);
        setStatusMsg(`Excel fayldan ${added.length} ta dars jadvali yuklandi (${file.name}).`);
      }
    } catch (err: unknown) {
      setStatusMsg(err instanceof Error ? err.message : 'Faylni o‘qishda xatolik.');
    } finally {
      e.target.value = '';
    }
  }

  function handleAddSingle() {
    try {
      const tid = teacherId || teachers[0]?.id || '';
      teacherOversightService.addLessonSchedule({
        lessonDate: selectedDate,
        para: paraNum,
        groupName,
        subject,
        teacherId: tid,
        orgId: activeOrganizationId,
      });
      setGroupName('');
      setSubject('');
      setTick((n) => n + 1);
      setStatusMsg("Dars jadvalga qo'shildi.");
    } catch (err: unknown) {
      setStatusMsg(err instanceof Error ? err.message : 'Xatolik.');
    }
  }

  function handleSaveParaSlot(idx: number, field: 'start' | 'end', val: string) {
    const copy = paraTimes.map((s, i) => (i === idx ? { ...s, [field]: val } : s));
    setParaTimes(copy);
    saveParaTimes(copy);
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Dars jadvali"
        subtitle="Barcha foydalanuvchilar uchun umumiy dars jadvali, Excel yuklash va para vaqtlari"
      />

      {statusMsg && (
        <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-2.5 text-sm font-medium text-blue-900">
          {statusMsg}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3 rounded-2xl border bg-white p-4 shadow-sm">
        <Input type="date" value={selectedDate} onChange={(e) => setSelectedDate(e.target.value)} className="w-auto" />
        <Select value={filterPara} onChange={(e) => setFilterPara(e.target.value)} className="w-auto">
          <option value="all">Barcha paralar</option>
          <option value="1">1-para</option>
          <option value="2">2-para</option>
          <option value="3">3-para</option>
          <option value="4">4-para</option>
        </Select>
        <Input
          placeholder="O'qituvchi, guruh yoki fan bo'yicha qidirish..."
          value={filterQuery}
          onChange={(e) => setFilterQuery(e.target.value)}
          className="min-w-[220px] flex-1"
        />
      </div>

      {canManage && (
        <div className="space-y-4 rounded-2xl border bg-white p-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900">Excel (.xlsx / .csv) dars jadvali yuklash</h2>
              <p className="text-xs text-slate-500">
                Ustunlar tartibi: <span className="font-semibold">para, guruh, fan, o'qituvchi</span> (yoki sana, para, guruh, fan, o'qituvchi)
              </p>
            </div>
            <label className="cursor-pointer rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700">
              Excel / CSV fayl yuklash
              <input type="file" accept=".xlsx,.xls,.csv,.txt" onChange={handleFileUpload} className="hidden" />
            </label>
          </div>

          <div className="grid gap-2 sm:grid-cols-5">
            <Select value={String(paraNum)} onChange={(e) => setParaNum(Number(e.target.value))}>
              <option value="1">1-para</option>
              <option value="2">2-para</option>
              <option value="3">3-para</option>
              <option value="4">4-para</option>
            </Select>
            <Select value={teacherId || teachers[0]?.id || ''} onChange={(e) => setTeacherId(e.target.value)}>
              {teachers.length === 0 ? (
                <option value="">O'qituvchi tanlang (yoki Excel yuklang)</option>
              ) : (
                teachers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.full_name}
                  </option>
                ))
              )}
            </Select>
            <Input placeholder="Guruh (masalan: 21-AX)" value={groupName} onChange={(e) => setGroupName(e.target.value)} />
            <Input placeholder="Fan nomi" value={subject} onChange={(e) => setSubject(e.target.value)} />
            <Button type="button" onClick={handleAddSingle}>Dars qo'shish</Button>
          </div>

          <div className="border-t pt-3">
            <div className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">
              Para tugash vaqtlari (avtomatik tekshiruv uchun)
            </div>
            <div className="grid gap-2 sm:grid-cols-4">
              {paraTimes.map((slot, idx) => (
                <div key={slot.para} className="flex items-center justify-between gap-2 rounded-xl border bg-slate-50 px-3 py-2 text-xs">
                  <span className="font-bold">{slot.para}-para:</span>
                  <input
                    type="time"
                    value={slot.start}
                    onChange={(e) => handleSaveParaSlot(idx, 'start', e.target.value)}
                    className="rounded border bg-white px-1.5 py-1"
                  />
                  <span>–</span>
                  <input
                    type="time"
                    value={slot.end}
                    onChange={(e) => handleSaveParaSlot(idx, 'end', e.target.value)}
                    className="rounded border bg-white px-1.5 py-1"
                  />
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      <div className="overflow-x-auto rounded-2xl border bg-white shadow-sm">
        <table className="min-w-full divide-y divide-slate-200 text-sm">
          <thead className="bg-slate-50 text-left text-xs font-semibold uppercase text-slate-600">
            <tr>
              <th className="px-4 py-3">Para</th>
              <th className="px-4 py-3">Guruh</th>
              <th className="px-4 py-3">Fan</th>
              <th className="px-4 py-3">O'qituvchi</th>
              <th className="px-4 py-3">Holat</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {schedules.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-6 text-center text-slate-500">
                  Tanlangan sana va filtr bo‘yicha dars jadvali topilmadi.
                </td>
              </tr>
            ) : (
              schedules.map((s) => (
                <tr key={s.id}>
                  <td className="px-4 py-3 font-semibold">{s.para}-para</td>
                  <td className="px-4 py-3">{s.group_name}</td>
                  <td className="px-4 py-3">{s.subject}</td>
                  <td className="px-4 py-3 font-medium">{s.teacher_name}</td>
                  <td className="px-4 py-3">
                    {s.status === 'completed' ? (
                      <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-semibold text-emerald-800">
                        Dars o'tdi
                      </span>
                    ) : s.status === 'missed' ? (
                      <span className="rounded-full bg-red-100 px-2.5 py-1 text-xs font-semibold text-red-800">
                        Darsda bo'lmadi
                      </span>
                    ) : (
                      <span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-800">
                        Kutilmoqda
                      </span>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
