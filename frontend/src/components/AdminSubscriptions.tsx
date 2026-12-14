import React, { useEffect, useMemo, useState } from 'react';
import { supabase } from '../services/supabase';

type Holat = 'active' | 'expired' | 'pending' | 'none';

interface SubRow {
  user_id: string;
  full_name: string | null;
  email: string | null;
  role: string | null;
  is_active: boolean;
  plan: string | null;
  holat: Holat;
  expires_at: string | null;
  last_request_status: string | null;
  last_request_amount: number | null;
  last_request_at: string | null;
}

const ROLE: Record<string, string> = {
  admin: 'Admin',
  group_leader: 'Guruh rahbari',
  navbatchi: 'Navbatchi',
  davomatchi: 'Davomatchi',
  manaviyatchi: 'Ma‘naviyatchi',
  direktor: 'Direktor'
};

const HOLAT: Record<Holat, { label: string; cls: string }> = {
  active: { label: 'Obuna bor', cls: 'bg-green-100 text-green-800' },
  none: { label: 'Obuna yo‘q', cls: 'bg-gray-100 text-gray-700' },
  expired: { label: 'Muddati tugagan', cls: 'bg-red-100 text-red-700' },
  pending: { label: 'Kutilmoqda', cls: 'bg-yellow-100 text-yellow-800' }
};

const PLAN: Record<string, string> = { monthly: 'Oylik', yearly: 'Yillik', free: 'Bepul' };
const REQ: Record<string, string> = { pending: 'Kutilmoqda', approved: 'Tasdiqlangan', rejected: 'Rad etilgan' };

export const AdminSubscriptions: React.FC = () => {
  const [rows, setRows] = useState<SubRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [allowed, setAllowed] = useState(true);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | 'active' | 'none'>('all');
  const [q, setQ] = useState('');

  const load = async () => {
    if (!supabase) {
      setAllowed(false);
      setLoading(false);
      return;
    }
    setLoading(true);
    setErrMsg(null);
    const { data, error } = await supabase.rpc('subscription_overview');
    if (error) {
      if (error.code === '42501') setAllowed(false);
      else setErrMsg(error.message);
    } else {
      setAllowed(true);
      setRows(((data ?? []) as SubRow[]).filter((r) => r.is_active));
    }
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, []);

  const activeCount = rows.filter((r) => r.holat === 'active').length;
  const noneCount = rows.length - activeCount;

  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return rows.filter((r) => {
      if (filter === 'active' && r.holat !== 'active') return false;
      if (filter === 'none' && r.holat === 'active') return false;
      if (!s) return true;
      return (r.full_name ?? '').toLowerCase().includes(s) || (r.email ?? '').toLowerCase().includes(s);
    });
  }, [rows, filter, q]);

  if (!allowed || loading) return null;

  const tab = (key: 'all' | 'active' | 'none', label: string, n: number) => (
    <button
      type="button"
      onClick={() => setFilter(key)}
      className={
        'rounded-lg border px-3 py-1 text-xs font-medium ' +
        (filter === key ? 'bg-gray-900 text-white border-gray-900' : 'text-gray-700 hover:bg-gray-50')
      }
    >
      {label} ({n})
    </button>
  );

  return (
    <div className="mt-4 rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-lg font-bold text-gray-900">Obunalar</h3>
        <button
          type="button"
          onClick={load}
          className="rounded-lg border px-3 py-1 text-xs font-medium text-gray-700 hover:bg-gray-50"
        >
          Yangilash
        </button>
      </div>

      {errMsg && <div className="mb-3 rounded-xl bg-red-50 p-3 text-xs font-medium text-red-800">{errMsg}</div>}

      <div className="mb-3 flex flex-wrap gap-2">
        {tab('all', 'Hammasi', rows.length)}
        {tab('active', 'Obuna bor', activeCount)}
        {tab('none', 'Obuna yo‘q', noneCount)}
      </div>

      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Ism yoki email bo‘yicha qidirish"
        className="mb-3 w-full rounded-lg border border-gray-200 px-3 py-2 text-sm"
      />

      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-left text-xs">
          <thead>
            <tr className="border-b text-gray-500">
              <th className="py-2 pr-3 font-medium">F.I.O.</th>
              <th className="py-2 pr-3 font-medium">Rol</th>
              <th className="py-2 pr-3 font-medium">Holat</th>
              <th className="py-2 pr-3 font-medium">Tarif</th>
              <th className="py-2 pr-3 font-medium">Tugash sanasi</th>
              <th className="py-2 font-medium">Oxirgi so‘rov</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.user_id} className="border-b border-gray-100 align-top">
                <td className="py-2 pr-3">
                  <div className="font-semibold text-gray-900">{r.full_name || 'Ism topilmadi'}</div>
                  <div className="text-[11px] text-gray-400">{r.email || '—'}</div>
                </td>
                <td className="py-2 pr-3 text-gray-700">{ROLE[r.role ?? ''] ?? r.role ?? '—'}</td>
                <td className="py-2 pr-3">
                  <span className={'rounded-full px-2 py-0.5 text-[11px] font-semibold ' + HOLAT[r.holat].cls}>
                    {HOLAT[r.holat].label}
                  </span>
                </td>
                <td className="py-2 pr-3 text-gray-700">{r.plan ? PLAN[r.plan] ?? r.plan : '—'}</td>
                <td className="py-2 pr-3 text-gray-700">
                  {r.expires_at ? new Date(r.expires_at).toLocaleDateString('uz-UZ') : '—'}
                </td>
                <td className="py-2 text-gray-700">
                  {r.last_request_status ? REQ[r.last_request_status] ?? r.last_request_status : '—'}
                  {r.last_request_at ? (
                    <div className="text-[11px] text-gray-400">{new Date(r.last_request_at).toLocaleDateString('uz-UZ')}</div>
                  ) : null}
                </td>
              </tr>
            ))}
            {shown.length === 0 && (
              <tr>
                <td colSpan={6} className="py-4 text-center text-gray-500">
                  Hech narsa topilmadi.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
