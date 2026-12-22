import { useEffect, useMemo, useState } from 'react';
import {
  listNonWorkingDays,
  addNonWorkingDayRange,
  deleteNonWorkingDay,
  type NonWorkingDay,
} from '../services/nonWorkingDaysService';
import { Field, Input } from './Fields';
import Button from './Button';
import { errorMessage } from '../utils/format';

interface QuickPreset {
  label: string;
  start: string;
  end: string;
  reason: string;
}

function getQuickPresets(): QuickPreset[] {
  const year = new Date().getFullYear();
  const nextYear = year + 1;
  return [
    {
      label: `Yangi yil (${nextYear}-01-01)`,
      start: `${nextYear}-01-01`,
      end: `${nextYear}-01-01`,
      reason: 'Yangi yil bayrami',
    },
    {
      label: `Yangi yil ta'tili (${nextYear}-01-01 — 01-05)`,
      start: `${nextYear}-01-01`,
      end: `${nextYear}-01-05`,
      reason: "Yangi yil ta'tili",
    },
  ];
}

export default function NonWorkingDaysSettings() {
  const [items, setItems] = useState<NonWorkingDay[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [reason, setReason] = useState('Bayram kuni');
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);

  const presets = useMemo(() => getQuickPresets(), []);

  const upcomingItems = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10);
    return [...items]
      .filter((i) => i.day_date >= today)
      .sort((a, b) => a.day_date.localeCompare(b.day_date))
      .slice(0, 3);
  }, [items]);

  async function load() {
    setLoading(true);
    try {
      const data = await listNonWorkingDays();
      setItems(data);
    } catch (err) {
      setMsg({ text: errorMessage(err), ok: false });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function applyRange(sDate: string, eDate: string, labelReason: string) {
    if (!sDate) {
      setMsg({ text: 'Iltimos, boshlanish sanasini tanlang', ok: false });
      return;
    }
    const targetEnd = eDate || sDate;
    if (targetEnd < sDate) {
      setMsg({ text: "Tugash sanasi boshlanish sanasidan oldin bo'lishi mumkin emas", ok: false });
      return;
    }
    setSaving(true);
    setMsg(null);
    try {
      const added = await addNonWorkingDayRange(sDate, targetEnd, labelReason);
      await load();
      setStartDate('');
      setEndDate('');
      setReason('Dam olish kuni');
      setMsg({
        text:
          added.length > 1
            ? `${added.length} ta kun muvaffaqiyatli qo'shildi (${labelReason})`
            : `Dam olish kuni qo'shildi (${labelReason})`,
        ok: true,
      });
    } catch (err) {
      setMsg({ text: errorMessage(err), ok: false });
    } finally {
      setSaving(false);
    }
  }

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    await applyRange(startDate, endDate || startDate, reason);
  }

  async function handleDelete(id: string) {
    setMsg(null);
    try {
      await deleteNonWorkingDay(id);
      setItems((prev) => prev.filter((item) => item.id !== id));
      setMsg({ text: "Sana ro'yxatdan o'chirildi", ok: true });
    } catch (err) {
      setMsg({ text: errorMessage(err), ok: false });
    }
  }

  return (
    <div className="card mt-4 p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold tracking-wide text-slate-800 uppercase">
            Dam olish va bayram kunlari
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Bitta kun yoki sana oralig&apos;ini (dan — gacha) belgilang. Yakshanba kunlari avtomatik dam olish hisoblanadi.
          </p>
        </div>
        <span className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-bold text-indigo-700 ring-1 ring-inset ring-indigo-200">
          Jami: {items.length} kun
        </span>
      </div>

      {upcomingItems.length > 0 && (
        <div className="mb-4 rounded-2xl border border-amber-200/90 bg-gradient-to-r from-amber-50 to-orange-50/70 p-3.5">
          <div className="mb-2 text-xs font-bold tracking-wide text-amber-900 uppercase">
            Yaqinlashayotgan dam olish kunlari
          </div>
          <div className="flex flex-wrap gap-2">
            {upcomingItems.map((u) => (
              <span
                key={u.id}
                className="inline-flex items-center gap-1.5 rounded-xl bg-white px-2.5 py-1 text-xs font-semibold text-amber-900 shadow-2xs ring-1 ring-amber-200/80"
              >
                <span>{u.day_date}</span>
                <span className="text-amber-500">•</span>
                <span className="font-medium text-slate-700">{u.reason}</span>
              </span>
            ))}
          </div>
        </div>
      )}

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <span className="text-xs font-semibold text-slate-500">Tezkor qo&apos;shish:</span>
        {presets.map((p) => (
          <button
            key={p.label}
            type="button"
            disabled={saving}
            onClick={() => void applyRange(p.start, p.end, p.reason)}
            className="rounded-xl border border-indigo-200 bg-indigo-50/70 px-3 py-1.5 text-xs font-semibold text-indigo-800 transition hover:bg-indigo-100 disabled:opacity-50"
          >
            + {p.label}
          </button>
        ))}
      </div>

      <form onSubmit={handleAdd} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 sm:items-end">
        <Field label="Sanadan">
          <Input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            required
          />
        </Field>
        <Field label="Sanagacha (ixtiyoriy)">
          <Input
            type="date"
            value={endDate}
            min={startDate || undefined}
            onChange={(e) => setEndDate(e.target.value)}
          />
        </Field>
        <Field label="Sabab / Nomi">
          <Input
            type="text"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Masalan: Ta'til, Bayram"
          />
        </Field>
        <div className="sm:pb-0.5">
          <Button type="submit" disabled={saving || !startDate} className="w-full sm:w-auto">
            {saving ? "Qo'shilmoqda..." : "Qo'shish"}
          </Button>
        </div>
      </form>

      {msg && (
        <div
          className={`mt-3 rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
            msg.ok
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          {msg.text}
        </div>
      )}

      <div className="mt-4">
        {loading ? (
          <p className="text-xs text-slate-500">Yuklanmoqda...</p>
        ) : items.length === 0 ? (
          <p className="rounded-xl bg-slate-50 px-3.5 py-3 text-xs text-slate-500">
            Hozircha dam olish kunlari belgilanmagan.
          </p>
        ) : (
          <ul className="space-y-2">
            {items.map((item) => (
              <li
                key={item.id}
                className="flex items-center justify-between gap-3 rounded-xl bg-slate-50/80 px-3.5 py-2.5 text-sm"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-lg bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">
                    {item.day_date}
                  </span>
                  <span className="text-slate-700">{item.reason}</span>
                </div>
                <button
                  type="button"
                  onClick={() => void handleDelete(item.id)}
                  className="text-xs font-semibold text-rose-600 hover:text-rose-700"
                >
                  O&apos;chirish
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
