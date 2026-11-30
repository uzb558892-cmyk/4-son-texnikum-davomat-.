import React, { useState } from 'react';
import { supabase } from '../services/supabase';

interface PremiumModalProps {
  isOpen: boolean;
  onClose: () => void;
  userId: string;
}

const TBC_CARD_NUMBER = '9860 3501 5506 8900';
const TBC_CARD_HOLDER = '4-SON TEXNIKUM DAVOMAT';

export const PremiumModal: React.FC<PremiumModalProps> = ({ isOpen, onClose, userId }) => {
  const [selectedPlan, setSelectedPlan] = useState<'monthly' | 'yearly'>('yearly');
  const [receiptInfo, setReceiptInfo] = useState('');
  const [copied, setCopied] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  if (!isOpen) return null;

  const amount = selectedPlan === 'monthly' ? 8000 : 50000;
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

    const { error } = await supabase.from('payment_requests').insert([
      {
        user_id: userId,
        plan: selectedPlan,
        amount,
        receipt_url: receiptInfo.trim(),
        status: 'pending',
      },
    ]);

    setLoading(false);
    if (error) {
      setMessage('Xatolik: ' + error.message);
    } else {
      setMessage(`So‘rov yuborildi! Tasdiqlangach obuna ${durationLabel}ga faollashadi.`);
      setReceiptInfo('');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <div className="w-full max-w-md rounded-2xl bg-white p-6 text-gray-900 shadow-xl">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-xl font-bold">Premium Obuna</h2>
          <button type="button" onClick={onClose} className="text-gray-500 hover:text-gray-800 text-lg">
            ✕
          </button>
        </div>

        <div className="grid grid-cols-2 gap-3 mb-5">
          <button
            type="button"
            onClick={() => setSelectedPlan('monthly')}
            className={`rounded-xl border p-3 text-left ${
              selectedPlan === 'monthly' ? 'border-blue-600 bg-blue-50 ring-2 ring-blue-500' : 'border-gray-200'
            }`}
          >
            <div className="text-sm font-semibold">Oylik</div>
            <div className="text-lg font-bold mt-1">8 000 so‘m</div>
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
            <div className="text-lg font-bold mt-1">50 000 so‘m</div>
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

        <form onSubmit={handleSubmit} className="space-y-3">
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
