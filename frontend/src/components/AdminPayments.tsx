import React, { useEffect, useState } from 'react';
import { supabase } from '../services/supabase';
import { paymentCode } from '../utils/paymentCode';

interface PaymentRequest {
  id: string;
  user_id: string;
  plan: 'monthly' | 'yearly';
  amount: number;
  receipt_url: string | null;
  status: 'pending' | 'approved' | 'rejected';
  created_at: string;
}

interface PersonInfo {
  full_name: string | null;
  role: string | null;
  phone: string | null;
  job_title: string | null;
}

export const AdminPayments: React.FC = () => {
  const [requests, setRequests] = useState<PaymentRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [people, setPeople] = useState<Record<string, PersonInfo>>({});

  const loadRequests = async () => {
    if (!supabase) {
      setLoading(false);
      return;
    }

    setLoading(true);
    const { data, error } = await supabase
      .from('payment_requests')
      .select('*')
      .eq('status', 'pending')
      .order('created_at', { ascending: false });

    if (!error && data) {
      setRequests(data as PaymentRequest[]);
      const ids = Array.from(new Set((data as PaymentRequest[]).map((r) => r.user_id)));
      if (ids.length > 0) {
        const { data: profs } = await supabase
          .from('profiles')
          .select('id, full_name, role, phone, job_title')
          .in('id', ids);
        const map: Record<string, PersonInfo> = {};
        for (const pr of (profs ?? []) as Array<Record<string, any>>) {
          map[String(pr.id)] = {
            full_name: pr.full_name ?? null,
            role: pr.role ?? null,
            phone: pr.phone ?? null,
            job_title: pr.job_title ?? null
          };
        }
        setPeople(map);
      }
    }
    setLoading(false);
  };

  useEffect(() => {
    loadRequests();
  }, []);

  const handleApprove = async (req: PaymentRequest) => {
    if (!supabase) return;
    setBusyId(req.id);
    setNotice(null);

    const { error } = await supabase.rpc('approve_payment_request', {
      request_id: req.id,
    });

    setBusyId(null);
    if (error) {
      setNotice('Tasdiqlashda xatolik: ' + error.message);
    } else {
      const days = req.plan === 'yearly' ? 365 : 30;
      setNotice(`Tasdiqlandi! Foydalanuvchiga +${days} kun Premium qo‘shildi.`);
      loadRequests();
    }
  };

  const handleReject = async (id: string) => {
    if (!supabase) return;
    setBusyId(id);
    setNotice(null);

    const { error } = await supabase.rpc('reject_payment_request', {
      request_id: id,
    });

    setBusyId(null);
    if (error) {
      setNotice('Rad etishda xatolik: ' + error.message);
    } else {
      setNotice('So‘rov rad etildi.');
      loadRequests();
    }
  };

  if (loading) {
    return <div className="p-4 text-sm text-gray-500">To‘lov so‘rovlari yuklanmoqda...</div>;
  }

  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-lg font-bold text-gray-900">Kutilayotgan to‘lovlar</h3>
        <button
          type="button"
          onClick={loadRequests}
          className="rounded-lg border px-3 py-1 text-xs font-medium text-gray-700 hover:bg-gray-50"
        >
          Yangilash
        </button>
      </div>

      {notice && (
        <div className="mb-4 rounded-xl bg-green-50 p-3 text-xs font-medium text-green-900">
          {notice}
        </div>
      )}

      {requests.length === 0 ? (
        <p className="text-sm text-gray-500">Hozircha tasdiqlanmagan to‘lov so‘rovlari yo‘q.</p>
      ) : (
        <div className="space-y-3">
          {requests.map((req) => (
            <div
              key={req.id}
              className="flex flex-col justify-between gap-3 rounded-xl border border-gray-100 bg-gray-50 p-3.5 sm:flex-row sm:items-center"
            >
              <div className="text-sm">
                <div className="font-semibold text-gray-900">
                  {req.plan === 'yearly' ? 'Yillik (365 kun)' : 'Oylik (30 kun)'} —{' '}
                  {req.amount.toLocaleString('uz-UZ')} so‘m
                </div>
                <div className="text-xs text-gray-600 mt-0.5">
                  Chek / izoh: {req.receipt_url || 'Ko‘rsatilmagan'}
                </div>
                <div className="text-[11px] text-gray-400 mt-0.5">
                  Kod: {paymentCode(req.user_id)} · {people[req.user_id]?.full_name || 'Ism topilmadi'} · {people[req.user_id]?.role || '—'}
                  {people[req.user_id]?.phone ? ' · ' + people[req.user_id]?.phone : ''}
                  {' · '}{new Date(req.created_at).toLocaleString('uz-UZ')}
                </div>
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={busyId === req.id}
                  onClick={() => handleApprove(req)}
                  className="rounded-lg bg-green-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-green-700 disabled:opacity-50"
                >
                  Tasdiqlash
                </button>
                <button
                  type="button"
                  disabled={busyId === req.id}
                  onClick={() => handleReject(req.id)}
                  className="rounded-lg bg-red-100 px-3.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-200 disabled:opacity-50"
                >
                  Rad etish
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
