import { useEffect, useState } from 'react';
import {
  listNonWorkingDays,
  addNonWorkingDayRange,
  deleteNonWorkingDay,
  type NonWorkingDay,
} from '../services/nonWorkingDaysService';
import { Field, Input } from './Fields';
import Button from './Button';
import { errorMessage } from '../utils/format';

export default function NonWorkingDaysSettings() {
  const [items, setItems] = useState<NonWorkingDay[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [reason, setReason] = useState('Bayram kuni');
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);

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

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    if (!startDate) {
      setMsg({ text: 'Iltimos, boshlanish sanasini tanlang', ok: false });
      return;
    }
    const targetEnd = endDate || startDate;
    if (targetEnd < startDate) {
      setMsg({ text: "Tugash sanasi boshlanish sanasidan oldin bo'lishi mumkin emas", ok: false });
      return;
    }
    setSaving(true);
    setMsg(null);
    try {
      const added = await addNonWorkingDayRange(startDate, targetEnd, reason);
      await load();
      setStartDate('');
      setEndDate('');
      setReason('Dam olish kuni');
      setMsg({
        text:
          added.length > 1
            ? `${added.length} ta kun muvaffaqiyatli qo'shildi`
            : "Dam olish kuni muvaffaqiyatli qo'shildi",
        ok: true,
      });
    } catch (err) {
      setMsg({ text: errorMessage(err), ok: false });
    } finally {
      setSaving(false);
    }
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
      <h2 className="mb-1 text-sm font-bold tracking-wide text-slate-800 uppercase">
        Dam olish va bayram kunlari
      </h2>
      <p className="mb-4 text-xs text-slate-500">
        Bitta kun yoki sana oralig&apos;ini (dan — gacha) belgilang. Belgilangan kunlarda davomat olinmagan bo&apos;lsa, xato yoki dars qoldirish sifatida hisoblanmaydi.
      </p>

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
