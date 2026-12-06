import React, { useEffect, useState } from 'react';
import { supabase } from '../services/supabase';
import { paymentCode } from '../utils/paymentCode';

interface PremiumModalProps {
  isOpen: boolean;
  onClose: () => void;
  userId: string;
}

interface MyRequestSummary {
  id: string;
  plan: 'monthly' | 'yearly';
  amount: number;
  status: 'pending' | 'approved' | 'rejected';
  created_at: string;
}

const TBC_CARD_NUMBER = '9860 3501 5506 8900';
const TBC_CARD_HOLDER = '4-SON TEXNIKUM DAVOMAT';

export const PremiumModal: React.FC<PremiumModalProps> = ({ isOpen, onClose, userId }) => {
  const [selectedPlan, setSelectedPlan] = useState<'monthly' | 'yearly'>('yearly');
  const [senderInfo, setSenderInfo] = useState('');
  const [receiptInfo, setReceiptInfo] = useState('');
  const [copied, setCopied] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [lastRequest, setLastRequest] = useState<MyRequestSummary | null>(null);

  useEffect(() => {
    if (!isOpen || !userId || !supabase) return;

    let active = true;
    supabase
      .from('payment_requests')
      .select('id, plan, amount, status, created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()
      .then(({ data }) => {
        if (active && data) {
          setLastRequest(data as MyRequestSummary);
        }
      });

    return () => {
      active = false;
    };
  }, [isOpen, userId]);

  if (!isOpen) return null;

  const amount = selectedPlan === 'monthly' ? 10000 : 65000;
  const code = paymentCode(userId);
  const durationLabel = selectedPlan === 'monthly' ? '30 kun' : '365 kun (1 yil)';

  const handleCopy = () => {
    navigator.clipboard?.writeText(TBC_CARD_NUMBER.replace(/\s+/g, ''));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase) {
      setMessage('Xatolik: Supabase ulanishi topilmadi.');
      return;
    }

    setLoading(true);
    setMessage(null);

    const combinedNote = senderInfo.trim()
      ? `${senderInfo.trim()} | ${receiptInfo.trim()}`
      : receiptInfo.trim();

    const { data, error } = await supabase
      .from('payment_requests')
      .insert([
        {
          user_id: userId,
          plan: selectedPlan,
          amount,
          receipt_url: `[${code}] ${combinedNote}`,
          status: 'pending',
        },
      ])
      .select('id, plan, amount, status, created_at')
      .single();

    setLoading(false);
    if (error) {
      setMessage('Xatolik: ' + error.message);
    } else {
      if (data) setLastRequest(data as MyRequestSummary);
      setMessage(`So‘rov yuborildi! Tasdiqlangach obuna ${durationLabel}ga faollashadi.`);
      setReceiptInfo('');
    }
  };

  const statusBadge: Record<MyRequestSummary['status'], { text: string; cls: string }> = {
    pending: { text: 'Tekshirilmoqda', cls: 'bg-amber-100 text-amber-800' },
    approved: { text: 'Tasdiqlangan', cls: 'bg-emerald-100 text-emerald-800' },
    rejected: { text: 'Rad etilgan', cls: 'bg-rose-100 text-rose-800' },
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <div className="w-full max-w-md rounded-2xl bg-white p-6 text-gray-900 shadow-xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-xl font-bold">Premium Obuna</h2>
          <button type="button" onClick={onClose} className="text-gray-500 hover:text-gray-800 text-lg">
            ✕
          </button>
        </div>

        <p className="text-xs text-gray-600 mb-4">
          O‘qituvchi va administratorlar uchun davomat, o‘quvchilar, guruhlar va hisobot modullari uchun obuna.
          Ota-onalar sahifasi esa har doim bepul.
        </p>

        {lastRequest && (
          <div className="mb-4 rounded-xl border border-gray-200 bg-gray-50 p-3 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-gray-800">Oxirgi so‘rovingiz:</span>
              <span className={`rounded-full px-2.5 py-0.5 font-semibold ${statusBadge[lastRequest.status].cls}`}>
                {statusBadge[lastRequest.status].text}
              </span>
            </div>
            <div className="mt-1 text-gray-600">
              {lastRequest.plan === 'yearly' ? 'Yillik (365 kun)' : 'Oylik (30 kun)'} —{' '}
              {lastRequest.amount.toLocaleString('uz-UZ')} so‘m
            </div>
          </div>
        )}

        <div className="grid grid-cols-2 gap-3 mb-5">
          <button
            type="button"
            onClick={() => setSelectedPlan('monthly')}
            className={`rounded-xl border p-3 text-left ${
              selectedPlan === 'monthly' ? 'border-blue-600 bg-blue-50 ring-2 ring-blue-500' : 'border-gray-200'
            }`}
          >
            <div className="text-sm font-semibold">Oylik</div>
            <div className="text-lg font-bold mt-1">10 000 so‘m</div>
            <div className="text-xs text-gray-500 mt-1">30 kun</div>
          </button>

          <button
            type="button"
            onClick={() => setSelectedPlan('yearly')}
            className={`relative rounded-xl border p-3 text-left ${
              selectedPlan === 'yearly' ? 'border-blue-600 bg-blue-50 ring-2 ring-blue-500' : 'border-gray-200'
            }`}
          >
            <span className="absolute -top-2.5 right-2 rounded-full bg-green-600 px-2 py-0.5 text-[10px] font-bold text-white">
              5 oy tekin
            </span>
            <div className="text-sm font-semibold">Yillik</div>
            <div className="text-lg font-bold mt-1">65 000 so‘m</div>
            <div className="text-xs text-gray-500 mt-1">365 kun (~4 167 so‘m/oy)</div>
          </button>
        </div>

        <div className="rounded-xl bg-gray-100 p-3.5 mb-4">
          <div className="text-xs text-gray-500 mb-1">TBC Bank karta ({TBC_CARD_HOLDER})</div>
          <div className="flex items-center justify-between">
            <span className="font-mono font-bold text-base">{TBC_CARD_NUMBER}</span>
            <button
              type="button"
              onClick={handleCopy}
              className="rounded-lg bg-blue-600 px-3 py-1 text-xs font-medium text-white hover:bg-blue-700"
            >
              {copied ? 'Nusxalandi!' : 'Nusxa olish'}
            </button>
          </div>
          <div className="text-xs text-gray-600 mt-2">
            To‘lov summasi: <strong>{amount.toLocaleString('uz-UZ')} so‘m</strong>
          </div>
        </div>

        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 mb-4">
          <div className="text-xs text-amber-900 mb-1">To‘lov izohiga shu kodni yozing:</div>
          <div className="flex items-center justify-between">
            <span className="font-mono font-bold text-base text-amber-900">{code}</span>
            <button
              type="button"
              onClick={() => navigator.clipboard?.writeText(code)}
              className="rounded-lg bg-amber-600 px-3 py-1 text-xs font-medium text-white hover:bg-amber-700"
            >
              Nusxa olish
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">
              Ism-familiya, lavozim va texnikum
            </label>
            <input
              type="text"
              required
              placeholder="Masalan: Aliyev Vali, o‘qituvchi, 2-son Texnikum"
              value={senderInfo}
              onChange={(e) => setSenderInfo(e.target.value)}
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">
              Chek havolasi yoki to‘lov vaqti / izoh
            </label>
            <input
              type="text"
              required
              placeholder="Masalan: 10:15 da TBC orqali o'tkazdim"
              value={receiptInfo}
              onChange={(e) => setReceiptInfo(e.target.value)}
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
            />
          </div>

          {message && <div className="rounded-lg bg-blue-50 p-2.5 text-xs text-blue-800">{message}</div>}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-blue-600 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {loading ? 'Yuborilmoqda...' : 'To‘lov qildim — Yuborish'}
          </button>
        </form>
      </div>
    </div>
  );
};
