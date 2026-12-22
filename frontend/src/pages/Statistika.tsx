import { useMemo, useState } from 'react';
import { groupsService } from '../services';
import { statistikaService, type GroupStatRow } from '../services/statistikaService';
import { listNonWorkingDays, countNonWorkingDaysInRange } from '../services/nonWorkingDaysService';
import { useAsync } from '../hooks/useAsync';
import { useAuth } from '../context/AuthContext';
import { useOrganization } from '../context/OrganizationContext';
import { PremiumGate } from '../components/PremiumGate';
import PageHeader from '../components/PageHeader';
import DataTable, { type Column } from '../components/DataTable';
import Button from '../components/Button';
import { Select } from '../components/Fields';
import { ErrorBox } from '../components/Feedback';
import StatCard from '../components/StatCard';
import { todayISO } from '../utils/format';
import { exportExcel, exportWord, printHtml, tableHtml } from '../utils/export';

type Period = 'today' | 'week' | 'month' | 'custom';

function shift(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d + days);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

function pct(a: number, b: number): number {
  return b > 0 ? Math.round((a / b) * 100) : 0;
}

function formatDate(value: string): string {
  if (!value) return '';
  const [y, m, d] = value.split('-');
  return `${d}.${m}.${y}`;
}

function holat(r: GroupStatRow): { text: string; cls: string } {
  if (r.total_cnt === 0) return { text: 'Belgilanmagan', cls: 'bg-slate-100 text-slate-600' };
  if (r.unexcused_cnt > 0) return { text: 'Sababsiz qayd bor', cls: 'bg-red-100 text-red-700' };
  if (r.escaped_cnt > 0) return { text: 'Qochish qaydi bor', cls: 'bg-violet-100 text-violet-700' };
  if (r.excused_cnt > 0) return { text: 'Sababli qayd bor', cls: 'bg-amber-100 text-amber-700' };
  return { text: 'Faqat kelgan', cls: 'bg-emerald-100 text-emerald-700' };
}

export default function Statistika() {
  const { user } = useAuth();
  const { activeOrganizationId } = useOrganization();

  const today = todayISO();
  const [groupId, setGroupId] = useState('');
  const [period, setPeriod] = useState<Period>('today');
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [onlyUnexcused, setOnlyUnexcused] = useState(false);

  const groups = useAsync(
    () => groupsService.list(false, activeOrganizationId),
    [activeOrganizationId]
  );

  const holidays = useAsync(
    () => listNonWorkingDays(activeOrganizationId),
    [activeOrganizationId]
  );

  const nonWorkingCount = useMemo(
    () => countNonWorkingDaysInRange(from, to, holidays.data ?? []),
    [from, to, holidays.data]
  );

  const stats = useAsync(
    () => groupId && from <= to
      ? statistikaService.groupStats(groupId, from, to)
      : Promise.resolve([] as GroupStatRow[]),
    [groupId, from, to]
  );

  const rows = stats.data ?? [];
  const groupName = (groups.data ?? []).find((g) => g.id === groupId)?.name ?? '';

  const sum = useMemo(() => {
    const result = {
      present: 0,
      excused: 0,
      unexcused: 0,
      escaped: 0,
      total: 0,
      marked: 0
    };

    for (const r of rows) {
      result.present += r.present_cnt;
      result.excused += r.excused_cnt;
      result.unexcused += r.unexcused_cnt;
      result.escaped += r.escaped_cnt;
      result.total += r.total_cnt;
      if (r.total_cnt > 0) result.marked++;
    }
    return result;
  }, [rows]);

  const attendance = pct(sum.present, sum.total);
  const visibleRows = useMemo(
    () => onlyUnexcused ? rows.filter((r) => r.unexcused_cnt > 0) : rows,
    [rows, onlyUnexcused]
  );

  const headers = ["O'quvchi", 'Holat', 'Keldi', 'Sababli', 'Sababsiz', 'Qochdi', 'Foiz'];

  const exportRows = visibleRows.map((r) => [
    r.student_name,
    holat(r).text,
    r.present_cnt,
    r.excused_cnt,
    r.unexcused_cnt,
    r.escaped_cnt,
    r.total_cnt > 0 ? `${pct(r.present_cnt, r.total_cnt)}%` : '—'
  ]);

  const reportTitle = `Davomat statistikasi${groupName ? ` — ${groupName}` : ''}`;
  const subtitle = `Davr: ${formatDate(from)} — ${formatDate(to)}. Davomat: ${attendance}%`;

  const html = () => tableHtml(reportTitle, subtitle, headers, exportRows);

  const columns: Column<GroupStatRow>[] = [
    {
      key: 'name',
      header: "O'quvchi",
      sortBy: (r) => r.student_name,
      render: (r) => <span className="font-semibold text-slate-900">{r.student_name}</span>
    },
    {
      key: 'status',
      header: 'Davr holati',
      render: (r) => {
        const h = holat(r);
        return <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${h.cls}`}>{h.text}</span>;
      }
    },
    { key: 'present', header: 'Keldi', sortBy: (r) => r.present_cnt, render: (r) => <span className="font-semibold text-emerald-700">{r.present_cnt}</span> },
    { key: 'excused', header: 'Sababli', sortBy: (r) => r.excused_cnt, render: (r) => r.excused_cnt },
    { key: 'unexcused', header: 'Sababsiz', sortBy: (r) => r.unexcused_cnt, render: (r) => <span className={r.unexcused_cnt ? 'font-bold text-red-600' : ''}>{r.unexcused_cnt}</span> },
    { key: 'escaped', header: 'Qochdi', sortBy: (r) => r.escaped_cnt, render: (r) => r.escaped_cnt },
    {
      key: 'percent',
      header: 'Foiz',
      sortBy: (r) => pct(r.present_cnt, r.total_cnt),
      render: (r) => r.total_cnt > 0
        ? <span className="font-bold text-blue-700">{pct(r.present_cnt, r.total_cnt)}%</span>
        : '—'
    }
  ];

  const choosePeriod = (value: Period) => {
    setPeriod(value);
    const t = todayISO();
    setTo(t);
    if (value === 'today') setFrom(t);
    if (value === 'week') setFrom(shift(t, -6));
    if (value === 'month') setFrom(t.slice(0, 8) + '01');
  };

  return (
    <PremiumGate featureName="Statistika" userId={user?.id} userEmail={user?.email}>
      <>
        <PageHeader
          title="Statistika"
          subtitle="Davomat natijalari, guruh tahlili va hisobotlar"
        />

        <div className="mb-5 rounded-3xl border border-blue-200/80 bg-gradient-to-br from-blue-950 via-blue-900 to-indigo-900 p-5 text-white shadow-lg sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="text-xs font-bold uppercase tracking-[0.2em] text-blue-200">Davomat nazorati</div>
              <h2 className="mt-2 text-2xl font-extrabold sm:text-3xl">Guruh statistikasi</h2>
              <p className="mt-1 text-sm text-blue-100">O'quvchilar davomati bo'yicha batafsil tahlil</p>
            </div>
            <div className="rounded-2xl border border-white/20 bg-white/10 px-4 py-3 backdrop-blur">
              <div className="text-xs text-blue-100">Umumiy davomat</div>
              <div className="text-3xl font-black tabular-nums">{groupId ? `${attendance}%` : '—'}</div>
            </div>
          </div>

          <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl border border-white/15 bg-white/10 p-3">
              <div className="text-xs text-blue-100">Guruh</div>
              <div className="mt-1 truncate text-lg font-bold">{groupName || 'Tanlanmagan'}</div>
            </div>
            <div className="rounded-2xl border border-white/15 bg-white/10 p-3">
              <div className="text-xs text-blue-100">O'quvchilar</div>
              <div className="mt-1 text-lg font-bold">{groupId ? rows.length : '—'}</div>
            </div>
            <div className="rounded-2xl border border-white/15 bg-white/10 p-3">
              <div className="text-xs text-blue-100">Belgilanganlar</div>
              <div className="mt-1 text-lg font-bold">{groupId ? `${sum.marked} / ${rows.length}` : '—'}</div>
            </div>
            <div className="rounded-2xl border border-white/15 bg-white/10 p-3">
              <div className="text-xs text-blue-100">Davr</div>
              <div className="mt-1 text-lg font-bold">{formatDate(from)} — {formatDate(to)}</div>
            </div>
          </div>
        </div>

        <section className="mb-5 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="mb-3 flex items-center gap-2">
            <span className="text-lg">⚙️</span>
            <h3 className="font-bold text-slate-900">Hisobot sozlamalari</h3>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="text-sm font-semibold text-slate-700">
              Guruhni tanlang
              <Select aria-label="Guruh" className="mt-1 w-full" value={groupId} onChange={(e) => setGroupId(e.target.value)}>
                <option value="">Guruhni tanlang</option>
                {(groups.data ?? []).map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
              </Select>
            </label>

            <label className="text-sm font-semibold text-slate-700">
              Tayyor davr
              <Select aria-label="Davr" className="mt-1 w-full" value={period} onChange={(e) => choosePeriod(e.target.value as Period)}>
                <option value="today">Bugun</option>
                <option value="week">Oxirgi 7 kun</option>
                <option value="month">Shu oy</option>
                <option value="custom">Boshqa sana oralig'i</option>
              </Select>
            </label>

            <label className="text-sm font-semibold text-slate-700">
              Boshlanish sanasi
              <input
                type="date"
                value={from}
                max={to}
                onChange={(e) => { setFrom(e.target.value); setPeriod('custom'); }}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              />
            </label>

            <label className="text-sm font-semibold text-slate-700">
              Tugash sanasi
              <input
                type="date"
                value={to}
                min={from}
                max={today}
                onChange={(e) => { setTo(e.target.value); setPeriod('custom'); }}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              />
            </label>
          </div>
          {from > to && <p className="mt-2 text-sm font-semibold text-red-600">Boshlanish sanasi tugash sanasidan keyin bo'lishi mumkin emas.</p>}
        </section>

        {stats.error && <ErrorBox message={stats.error} onRetry={stats.reload} />}

        {groupId && (
          <>
            {nonWorkingCount > 0 && (
              <div className="mb-4 rounded-2xl border border-amber-200 bg-amber-50/90 px-4 py-3 text-sm font-medium text-amber-950">
                Tanlangan davrda <strong>{nonWorkingCount} ta</strong> dam olish / yakshanba kuni bor. Bu kunlarda olinmagan davomat qoldirish sifatida hisoblanmaydi.
              </div>
            )}
            <div className="mb-4 grid grid-cols-2 gap-3 xl:grid-cols-4">
              <StatCard label="Davomat foizi" value={`${attendance}%`} sub="Kelganlar / belgilangan holatlar" icon="📊" tone="blue" />
              <StatCard label="Keldi" value={sum.present} sub="Kelgan holatlar soni" icon="✅" tone="green" />
              <StatCard label="Sababli" value={sum.excused} sub="Sababli kelmaganlar" icon="📝" tone="amber" />
              <StatCard label="Sababsiz" value={sum.unexcused} sub="Sababsiz kelmaganlar" icon="⚠️" tone="red" />
            </div>

            <section className="mb-5 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-bold text-slate-900">Davomat taqsimoti</h3>
                  <p className="mt-1 text-xs text-slate-500">Tanlangan davrdagi barcha belgilangan holatlar</p>
                </div>
                <span className="text-sm font-bold text-slate-700">{sum.total} ta qayd</span>
              </div>
              <div className="mt-4 flex h-4 w-full overflow-hidden rounded-full bg-slate-100">
                {sum.total > 0 && <>
                  <div className="bg-emerald-500" style={{ width: `${sum.present / sum.total * 100}%` }} />
                  <div className="bg-amber-400" style={{ width: `${sum.excused / sum.total * 100}%` }} />
                  <div className="bg-red-500" style={{ width: `${sum.unexcused / sum.total * 100}%` }} />
                  <div className="bg-violet-500" style={{ width: `${sum.escaped / sum.total * 100}%` }} />
                </>}
              </div>
              <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-xs font-semibold text-slate-600">
                <span><span className="mr-1.5 inline-block h-2.5 w-2.5 rounded-full bg-emerald-500" />Keldi: {sum.present}</span>
                <span><span className="mr-1.5 inline-block h-2.5 w-2.5 rounded-full bg-amber-400" />Sababli: {sum.excused}</span>
                <span><span className="mr-1.5 inline-block h-2.5 w-2.5 rounded-full bg-red-500" />Sababsiz: {sum.unexcused}</span>
                <span><span className="mr-1.5 inline-block h-2.5 w-2.5 rounded-full bg-violet-500" />Qochdi: {sum.escaped}</span>
              </div>
            </section>

            <section className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-bold text-slate-900">O'quvchilar ro'yxati</h3>
                <p className="mt-1 text-xs text-slate-500">Jadval ustunlarini bosib saralashingiz mumkin.</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button variant={onlyUnexcused ? 'primary' : 'secondary'} onClick={() => setOnlyUnexcused((v) => !v)}>
                  {onlyUnexcused ? 'Barchasini ko‘rsatish' : '⚠️ Sababsizlarni ko‘rsatish'}
                </Button>
                <Button variant="secondary" disabled={!visibleRows.length} onClick={() => exportExcel('davomat-statistika', reportTitle, headers, exportRows)}>
                  Excel
                </Button>
                <Button variant="secondary" disabled={!visibleRows.length} onClick={() => exportWord('davomat-statistika', reportTitle, html())}>
                  Word
                </Button>
                <Button variant="secondary" disabled={!visibleRows.length} onClick={() => printHtml(reportTitle, html())}>
                  PDF / Chop etish
                </Button>
              </div>
            </section>

            <DataTable
              columns={columns}
              rows={visibleRows}
              rowKey={(r) => r.student_id}
              loading={stats.loading}
              empty={onlyUnexcused ? 'Sababsiz kelmagan o‘quvchi topilmadi' : "Ma'lumot topilmadi"}
            />
            <p className="mt-3 text-xs text-slate-500">
              Eslatma: “Davr holati” tanlangan davr ichida qayd etilgan holatlarni bildiradi. Foiz faqat belgilangan qaydlar asosida hisoblanadi.
            </p>
          </>
        )}

        {!groupId && !groups.loading && (
          <div className="rounded-2xl border border-dashed border-blue-200 bg-blue-50/60 px-5 py-10 text-center">
            <div className="text-4xl">📈</div>
            <h3 className="mt-3 font-bold text-slate-900">Guruhni tanlang</h3>
            <p className="mt-1 text-sm text-slate-600">Statistik ma'lumotlarni ko'rish uchun yuqoridan guruh tanlang.</p>
          </div>
        )}
      </>
    </PremiumGate>
  );
}
