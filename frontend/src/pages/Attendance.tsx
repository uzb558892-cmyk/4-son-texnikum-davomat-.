import { useEffect, useMemo, useState } from 'react';
import { attendanceService, groupsService, studentsService } from '../services';
import { listNonWorkingDays, getNonWorkingReason, type NonWorkingDay } from '../services/nonWorkingDaysService';
import { dutyService, todayTashkent } from '../services/dutyService';
import { useAuth } from '../context/AuthContext';
import { PremiumGate } from '../components/PremiumGate';
import { useOrganization } from '../context/OrganizationContext';
import { useAsync } from '../hooks/useAsync';
import PageHeader from '../components/PageHeader';
import MarkedBy from '../components/MarkedBy';
import { Field, Input, Select, SearchInput } from '../components/Fields';
import Button from '../components/Button';
import { ErrorBox, Toast } from '../components/Feedback';
import { STATUS_META, STATUS_ORDER } from '../utils/constants';
import { cx, errorMessage, todayISO } from '../utils/format';
import type { AttendanceRecord, AttendanceStatus } from '../types';

interface Mark { status: AttendanceStatus }

const BOX = 'mb-4 rounded-2xl border px-4 py-3 text-sm font-medium shadow-2xs';

export default function Attendance() {
  const { user, isReadOnly } = useAuth();
  const { activeOrganizationId } = useOrganization();
  const role = user?.role;
  const isAdmin = role === 'admin';
  const canPresent = role !== 'group_leader' || user?.can_mark_present === true;
  const seeAll = role !== 'group_leader';
  const isDuty = role === 'navbatchi';
  const [date, setDate] = useState(isDuty ? todayTashkent() : todayISO());
  const lesson = 1;
  const [groupId, setGroupId] = useState(seeAll ? '' : user?.group_id ?? '');
  const [q, setQ] = useState('');
  const [marks, setMarks] = useState<Record<string, Mark>>({});
  const [faceProtectedIds, setFaceProtectedIds] = useState<Set<string>>(new Set());
  const [nonWorkingDays, setNonWorkingDays] = useState<NonWorkingDay[]>([]);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<{ m: string; t: 'ok' | 'err' } | null>(null);
  const notify = (m: string, t: 'ok' | 'err' = 'ok') => { setToast({ m, t }); setTimeout(() => setToast(null), 2500); };

  useEffect(() => {
    let active = true;
    listNonWorkingDays(activeOrganizationId)
      .then((rows) => {
        if (active) setNonWorkingDays(rows);
      })
      .catch(() => {
        // Dam olish kunlari ro'yxatini yuklashda xato bo'lsa ham sahifa ishlashda davom etadi
      });
    return () => {
      active = false;
    };
  }, [activeOrganizationId]);

  const activeNonWorkingReason = useMemo(
    () => getNonWorkingReason(date, nonWorkingDays),
    [nonWorkingDays, date]
  );

  const groups = useAsync(() => groupsService.list(false, activeOrganizationId), [activeOrganizationId], { cacheKey: 'groups:' + activeOrganizationId });
  const locks = useAsync(() => attendanceService.getGroupLocks(date, false, activeOrganizationId), [date, activeOrganizationId]);

  useEffect(() => {
    if (!groupId && groups.data?.length) {
      const lockMap = locks.data ?? {};
      const firstOpen = groups.data.find((g) => {
        const lk = lockMap[g.id];
        return !lk || lk.markedBy === user?.id;
      });
      setGroupId((firstOpen ?? groups.data[0]).id);
    }
  }, [groups.data, locks.data, groupId, user?.id]);

  const currentLock = groupId ? (locks.data ?? {})[groupId] : undefined;
  const lockedByOther = !isAdmin && role !== 'davomatchi' && !(role === 'group_leader' && user?.can_edit_taken === true) && !!currentLock && !!user && currentLock.markedBy !== user.id;

  const dutyToday = useAsync(() => (user ? dutyService.isOnDutyToday(user.id) : Promise.resolve(false)), [user?.id]);
  const meOnDuty = dutyToday.data === true;
  const baseCanEdit = isAdmin || role === 'davomatchi' || role === 'group_leader' || (isDuty && meOnDuty);
  const canEdit = baseCanEdit && !lockedByOther && !isReadOnly;

  const students = useAsync(() => (groupId ? studentsService.list(groupId, false, activeOrganizationId) : Promise.resolve([])), [groupId]);
  const existing = useAsync(() => (groupId ? attendanceService.get(groupId, date, lesson) : Promise.resolve([])), [groupId, date, lesson]);

  useEffect(() => {
    const m: Record<string, Mark> = {};
    (existing.data ?? []).forEach((r) => { m[r.student_id] = { status: r.status }; });
    setMarks(m);
  }, [existing.data]);

  const list = useMemo(() => (students.data ?? []).filter((s) => s.full_name.toLowerCase().includes(q.toLowerCase())), [students.data, q]);
  const total = students.data?.length ?? 0;
  useEffect(() => {
    let active = true;
    const ids = (students.data ?? []).map((st) => st.id);
    if (!groupId || !date || ids.length === 0) {
      setFaceProtectedIds(new Set());
      return;
    }
    attendanceService.getFaceProtectedStudentIds(ids, date).then((arr) => {
      if (active) setFaceProtectedIds(new Set(arr));
    }).catch(() => {
      if (active) setFaceProtectedIds(new Set());
    });
    return () => { active = false; };
  }, [students.data, groupId, date]);

  const marked = (students.data ?? []).filter((s) => marks[s.id]).length;

  const canLeaderToggleRow = (studentId: string, nextStatus: AttendanceStatus): boolean => {
    if (role !== 'group_leader') return true;
    const currentStatus = marks[studentId]?.status;
    if (currentStatus !== 'unexcused' && currentStatus !== 'excused') return false;
    return nextStatus === 'unexcused' || nextStatus === 'excused';
  };

  const set = (id: string, status: AttendanceStatus) => {
    if (!canEdit) return;
    if (!canLeaderToggleRow(id, status)) return;
    setMarks((m) => ({ ...m, [id]: { status } }));
  };
  const allPresent = () => {
    if (!canPresent) return;
    if (!canEdit) return;
    setMarks(Object.fromEntries((students.data ?? []).map((s) => [s.id, { status: 'present' as const }])));
  };

  const clearMarks = () => {
    if (!canEdit) return;
    if (!window.confirm("Barcha belgilar tozalansinmi?")) return;
    setMarks({});
  };

  async function save() {
    if (!canEdit) return;
    const rows: AttendanceRecord[] = (students.data ?? []).filter((s) => marks[s.id]).map((s) => ({
      student_id: s.id, group_id: groupId, date, lesson, status: marks[s.id].status, skip_after: null
    }));
    if (!rows.length) return;
    setSaving(true);
    try {
      await attendanceService.save(rows);
      notify('Davomat saqlandi');
      existing.reload();
      locks.reload();
    } catch (e) {
      notify(errorMessage(e), 'err');
      locks.reload();
    } finally {
      setSaving(false);
    }
  }

  const visibleStatuses: AttendanceStatus[] = role === 'group_leader' ? ['unexcused', 'excused'] : STATUS_ORDER;
  const counts = visibleStatuses.map((s) => ({ s, n: (Object.values(marks) as Mark[]).filter((m) => m.status === s).length }));
  const dutyReady = isDuty;

  return (
    <PremiumGate featureName="Davomat" userId={user?.id} userEmail={user?.email}>
    <>
      <PageHeader title="Davomat" subtitle={canEdit ? "Sana va guruhni tanlab, o'quvchilarni belgilang" : "Davomatni ko'rish"} />
      {activeNonWorkingReason && (
        <div className={`${BOX} border-amber-300 bg-amber-50 text-amber-950`}>
          <strong>{date}</strong> — dam olish kuni ({activeNonWorkingReason}). Bu kunda davomat olinmagan bo&apos;lsa ham qoldirish deb hisoblanmaydi.
        </div>
      )}
      {dutyReady && (meOnDuty
        ? <div className={`${BOX} border-emerald-200 bg-emerald-50/90 text-emerald-800`}>Bugun sizning navbatchilik kuningiz. Davomat belgilashingiz mumkin.</div>
        : <div className={`${BOX} border-amber-200 bg-amber-50/90 text-amber-900`}>Bugun sizning navbatchilik kuningiz emas. Davomatni faqat ko'rishingiz mumkin.</div>)}
      {lockedByOther && (
        <div className={`${BOX} border-rose-200 bg-rose-50/95 text-rose-800`}>
          Bu guruhning davomati allaqachon <strong>{currentLock?.markedByName}</strong> tomonidan olingan. Boshqa navbatchi o&apos;zgartira olmaydi — boshqa guruhni tanlang.
        </div>
      )}
      {(role === 'manaviyatchi' || role === 'direktor') && <div className={`${BOX} border-indigo-200/80 bg-indigo-50/50 text-slate-700`}>Siz davomatni faqat ko'ra olasiz.</div>}

      <MarkedBy info={currentLock} />

      <div className="card mb-4 p-4 space-y-3">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Sana"><Input type="date" value={date} disabled={isDuty} onChange={(e) => e.target.value && setDate(e.target.value)} /></Field>
          <Field label="Guruh">
            <Select value={groupId} disabled={!seeAll} onChange={(e) => setGroupId(e.target.value)}>
              {(groups.data ?? []).map((g) => {
                const lk = (locks.data ?? {})[g.id];
                const isTaken = Boolean(lk);
                const hideLock = lk?.markedByRole === 'admin' || lk?.markedByRole === 'davomatchi';
                const suffix = lk && !hideLock
                  ? lk.markedBy === user?.id
                    ? ' (Siz olgansiz)'
                    : ` (Olingan — ${lk.markedByName})`
                  : isTaken
                    ? ' (Olingan)'
                    : ' • Olinmagan';
                return <option key={g.id} value={g.id}>{g.name}{suffix}</option>;
              })}
            </Select>
          </Field>
          <Field label="O'quvchi qidirish"><SearchInput value={q} onChange={setQ} placeholder="F.I.Sh." /></Field>
        </div>

        {seeAll && (groups.data?.length ?? 0) > 0 && (() => {
          const lockMap = locks.data ?? {};
          const unmarkedGroups = (groups.data ?? []).filter((g) => !lockMap[g.id]);
          return (
            <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-200/70 pt-2.5 text-xs">
              <span className="font-semibold text-slate-600">
                Olinmagan guruhlar ({unmarkedGroups.length}/{groups.data?.length ?? 0}):
              </span>
              {unmarkedGroups.length === 0 ? (
                <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 font-medium text-emerald-700">
                  Barcha guruhlardan davomat olingan
                </span>
              ) : (
                unmarkedGroups.map((g) => {
                  const active = g.id === groupId;
                  return (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => setGroupId(g.id)}
                      className={cx(
                        'rounded-full border px-2.5 py-0.5 font-medium transition-colors',
                        active
                          ? 'border-amber-600 bg-amber-600 text-white'
                          : 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
                      )}
                    >
                      • {g.name}
                    </button>
                  );
                })
              )}
            </div>
          );
        })()}
      </div>

      {(students.error || existing.error) && <ErrorBox message={(students.error || existing.error) as string} onRetry={() => { students.reload(); existing.reload(); }} />}

      <div className="card mb-4 flex flex-wrap items-center gap-2 px-4 py-3 text-xs">
        {counts.map(({ s, n }) => <span key={s} className={`tabular-nums rounded-full px-2.5 py-1 font-semibold ring-1 ring-inset ${STATUS_META[s].badge}`}>{STATUS_META[s].label}: {n}</span>)}
        <span className="tabular-nums rounded-full bg-indigo-50/80 px-2.5 py-1 font-semibold text-indigo-700 ring-1 ring-inset ring-indigo-200/70">Belgilandi: {marked} / {total}</span>
        {canEdit && (
          <div className="ml-auto flex flex-wrap gap-2">
            {isAdmin && <Button variant="secondary" onClick={allPresent} disabled={!total}>Hammasi keldi</Button>}
            {isAdmin && <Button variant="secondary" onClick={clearMarks} disabled={saving || marked === 0}>Tozalash</Button>}
            <Button onClick={save} disabled={saving || marked === 0}>{saving ? 'Saqlanmoqda...' : 'Saqlash'}</Button>
          </div>
        )}
      </div>

      <ul className="space-y-2.5">
        {students.loading ? <li className="card py-10 text-center text-sm font-medium text-slate-400">Yuklanmoqda...</li> :
          list.length === 0 ? <li className="card py-10 text-center text-sm font-medium text-slate-400">O'quvchilar topilmadi</li> :
          list.map((s, i) => {
            const m = marks[s.id];
            const isFaceProtected = faceProtectedIds.has(s.id);
            return (
              <li key={s.id} className={cx('rounded-2xl border bg-white p-3.5 shadow-2xs transition-all duration-150 hover:shadow-sm', m ? 'border-indigo-300 bg-indigo-50/70' : 'border-dashed border-amber-400 hover:border-amber-500')}>
                <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <span className="tabular-nums w-6 text-right text-xs font-bold text-slate-400">{i + 1}</span>
                    <span className={cx('h-8 w-1 shrink-0 rounded-full transition-colors', m ? STATUS_META[m.status].dot : 'bg-slate-200')} />
                    <div className="min-w-0">
                      <span className="block truncate text-sm font-semibold text-slate-900">{s.full_name}{isFaceProtected ? <span className="ml-2 rounded-md bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">Face ID</span> : null}</span>
                      <span className={cx('block text-xs font-semibold', m ? 'text-indigo-700' : 'text-amber-700')}>{m ? `✓ ${STATUS_META[m.status].label}` : 'Belgilanmagan'}</span>
                    </div>
                  </div>
                  <div className={cx('grid grid-cols-2 gap-2', role === 'group_leader' ? 'sm:grid-cols-2' : 'sm:grid-cols-4')}>
                    {visibleStatuses.map((st) => (
                      <button key={st} onClick={() => set(s.id, st)} disabled={!canEdit || (isFaceProtected && st !== 'present') || !canLeaderToggleRow(s.id, st)} aria-pressed={m?.status === st}
                        className={cx('rounded-xl border px-3 py-2 text-xs font-semibold transition-all duration-150 disabled:cursor-not-allowed disabled:opacity-60', m?.status === st ? cx(STATUS_META[st].active, 'ring-2 ring-slate-500 ring-offset-1 shadow-sm') : 'border-slate-200 bg-slate-50/50 text-slate-700 hover:border-indigo-200 hover:bg-indigo-50/40 hover:text-slate-900')}>
                        {m?.status === st ? '✓ ' : ''}{STATUS_META[st].label}
                      </button>
                    ))}
                  </div>
                </div>
              </li>
            );
          })}
      </ul>
      {canEdit && !students.loading && list.length > 0 && (
        <div className="mt-4 flex justify-end">
          <Button onClick={save} disabled={saving || marked === 0}>{saving ? 'Saqlanmoqda...' : 'Saqlash'}</Button>
        </div>
      )}
      {toast && <Toast message={toast.m} tone={toast.t} />}
    </>
    </PremiumGate>
  );
}
