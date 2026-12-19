import { useMemo, useState } from 'react';
import { groupsService } from '../services';
import { statistikaService, type GroupStatRow } from '../services/statistikaService';
import { useAsync } from '../hooks/useAsync';
import { useAuth } from '../context/AuthContext';
import { useOrganization } from '../context/OrganizationContext';
import { PremiumGate } from '../components/PremiumGate';
import PageHeader from '../components/PageHeader';
import DataTable, { type Column } from '../components/DataTable';
import Button from '../components/Button';
import { Select } from '../components/Fields';
import { ErrorBox } from '../components/Feedback';
import { todayISO } from '../utils/format';

type Period = 'today' | 'week' | 'month';

function shift(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d + days);
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${dt.getFullYear()}-${mm}-${dd}`;
}

function range(p: Period): [string, string] {
  const t = todayISO();
  if (p === 'today') return [t, t];
  if (p === 'week') return [shift(t, -6), t];
  return [t.slice(0, 8) + '01', t];
}

function pct(a: number, b: number): number {
  return b > 0 ? Math.round((a / b) * 100) : 0;
}

function holat(r: GroupStatRow): { text: string; cls: string } {
  if (r.total_cnt === 0) return { text: 'Belgilanmagan', cls: 'bg-slate-100 text-slate-600' };
  if (r.unexcused_cnt > 0) return { text: 'Sababsiz kelmadi', cls: 'bg-red-100 text-red-700' };
  if (r.escaped_cnt > 0) return { text: 'Darsdan qochdi', cls: 'bg-violet-100 text-violet-700' };
  if (r.excused_cnt > 0) return { text: 'Sababli kelmadi', cls: 'bg-amber-100 text-amber-700' };
  return { text: 'Keldi', cls: 'bg-emerald-100 text-emerald-700' };
}

export default function Statistika() {
  const { user } = useAuth();
  const { activeOrganizationId } = useOrganization();
  const [groupId, setGroupId] = useState('');
  const [period, setPeriod] = useState<Period>('today');
  const groups = useAsync(() => groupsService.list(false, activeOrganizationId), [activeOrganizationId]);
  const [from, to] = range(period);
  const stats = useAsync(
    () => (groupId ? statistikaService.groupStats(groupId, from, to) : Promise.resolve([] as GroupStatRow[])),
    [groupId, from, to]
  );
  const rows = stats.data ?? [];

  const sum = useMemo(() => {
    const t = { present: 0, excused: 0, unexcused: 0, escaped: 0, total: 0, marked: 0 };
    for (const r of rows) {
      t.present += r.present_cnt;
      t.excused += r.excused_cnt;
      t.unexcused += r.unexcused_cnt;
      t.escaped += r.escaped_cnt;
      t.total += r.total_cnt;
      if (r.total_cnt > 0) t.marked += 1;
    }
    return t;
  }, [rows]);

  const cols: Column<GroupStatRow>[] = [
    {
      key: 'n',
      header: "O'quvchi",
      sortBy: (r) => r.student_name,
      render: (r) => <span className="font-semibold text-slate-900">{r.student_name}</span>
    },
    {
      key: 'h',
      header: 'Holat',
      render: (r) => {
        const h = holat(r);
        return <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${h.cls}`}>{h.text}</span>;
      }
    },
    { key: 'p', header: 'Keldi', sortBy: (r) => r.present_cnt, render: (r) => r.present_cnt },
    { key: 'e', header: 'Sababli', sortBy: (r) => r.excused_cnt, render: (r) => r.excused_cnt },
    { key: 'u', header: 'Sababsiz', sortBy: (r) => r.unexcused_cnt, render: (r) => r.unexcused_cnt },
    { key: 'c', header: 'Qochdi', sortBy: (r) => r.escaped_cnt, render: (r) => r.escaped_cnt },
    {
      key: 'f',
      header: 'Foiz',
      sortBy: (r) => pct(r.present_cnt, r.total_cnt),
      render: (r) => (r.total_cnt > 0 ? `${pct(r.present_cnt, r.total_cnt)}%` : '—')
    }
  ];

  const box = 'rounded-2xl border border-blue-200/80 bg-white/90 p-4 shadow-sm';

  return (
    <PremiumGate featureName="Statistika" userId={user?.id} userEmail={user?.email}>
      <>
        <PageHeader
          title="Statistika"
          subtitle="Guruhni tanlang: davomat foizi va kim keldi, kim kelmadi"
          actions={
            <>
              <Select aria-label="Guruh" className="sm:w-44" value={groupId} onChange={(e) => setGroupId(e.target.value)}>
                <option value="">Guruhni tanlang</option>
                {(groups.data ?? []).map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </Select>
              <Select aria-label="Davr" className="sm:w-36" value={period} onChange={(e) => setPeriod(e.target.value as Period)}>
                <option value="today">Bugun</option>
                <option value="week">Oxirgi 7 kun</option>
                <option value="month">Shu oy</option>
              </Select>
              <Button variant="secondary" onClick={() => window.print()}>
                Chop etish
              </Button>
            </>
          }
        />

        {stats.error && <ErrorBox message={stats.error} onRetry={stats.reload} />}

        {groupId && (
          <div className="mb-4 grid grid-cols-2 gap-3">
            <div className={box}>
              <div className="text-3xl font-bold text-blue-950">{pct(sum.present, sum.total)}%</div>
              <div className="text-sm font-medium text-blue-900">Davomat foizi</div>
              <div className="text-xs text-blue-700/80">belgilangan darslar ichida</div>
            </div>
            <div className={box}>
              <div className="text-3xl font-bold text-blue-950">
                {sum.marked} / {rows.length}
              </div>
              <div className="text-sm font-medium text-blue-900">Belgilangan o'quvchilar</div>
              <div className="text-xs text-blue-700/80">
                sababli {sum.excused}, sababsiz {sum.unexcused}, qochdi {sum.escaped}
              </div>
            </div>
          </div>
        )}

        <DataTable
          columns={cols}
          rows={rows}
          rowKey={(r) => r.student_id}
          loading={stats.loading}
          empty={groupId ? "Ma'lumot topilmadi" : 'Avval guruhni tanlang'}
        />
      </>
    </PremiumGate>
  );
}
