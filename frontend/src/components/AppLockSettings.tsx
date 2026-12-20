import { useState } from 'react';
import { useAppLock } from '../context/AppLockContext';
import PatternInput from './PatternInput';

type Method = 'pin' | 'pattern';
type AutoLock = 'immediate' | '1' | '5' | '15';
export default function AppLockSettings() {
  const lock = useAppLock();
  const [method, setMethod] = useState<Method>('pin');
  const [secret, setSecret] = useState('');
  const [confirm, setConfirm] = useState('');
  const [autoLock, setAutoLock] = useState<AutoLock>(lock.autoLock);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  async function save(e: React.FormEvent) {
    e.preventDefault(); setMessage('');
    if (method === 'pin' && !/^\d{4}(\d{2})?$/.test(secret)) { setMessage('PIN 4 yoki 6 raqamdan iborat bo‘lishi kerak.'); return; }
    if (method === 'pattern' && secret.length < 4) { setMessage('Grafik kalit kamida 4 ta nuqtadan iborat bo‘lsin.'); return; }
    if (secret !== confirm) { setMessage('Tasdiqlash kodi mos kelmadi.'); return; }
    setBusy(true);
    try {
      if (lock.enabled) await lock.changeSecret(method, secret);
      else await lock.configure(method, secret, autoLock);
      lock.setAutoLock(autoLock); setSecret(''); setConfirm(''); setMessage('Qulf sozlamalari saqlandi.');
    } catch { setMessage('Saqlashda xatolik yuz berdi.'); } finally { setBusy(false); }
  }
  async function biometricToggle() {
    setBusy(true); setMessage('');
    try { await lock.setBiometric(!lock.biometricEnabled); setMessage(lock.biometricEnabled ? 'Biometrika o‘chirildi.' : 'Biometrika sozlandi.'); }
    catch (e) { setMessage(e instanceof Error ? e.message : 'Biometrika sozlanmadi.'); }
    finally { setBusy(false); }
  }
  return (
    <section className="card mt-4 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h2 className="text-sm font-bold uppercase tracking-wide text-slate-800">Ilova qulfi</h2><p className="mt-1 text-xs text-slate-500">Faqat ushbu qurilmada saqlanadi. Hisobdan chiqarmaydi.</p></div>
        <span className={`rounded-full px-3 py-1 text-xs font-bold ${lock.enabled ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>{lock.enabled ? 'Yoqilgan' : 'O‘chirilgan'}</span>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        {(['pin','pattern'] as Method[]).map(v => <button key={v} type="button" onClick={() => setMethod(v)} className={`rounded-xl border px-3 py-2 text-sm font-semibold ${method === v ? 'border-indigo-500 bg-indigo-50 text-indigo-700' : 'border-slate-200 text-slate-600'}`}>{v === 'pin' ? 'PIN-kod' : 'Grafik kalit'}</button>)}
      </div>
      <form onSubmit={save} className="mt-4 space-y-3">
        {method === 'pin' ? <label className="block text-xs font-semibold text-slate-600">Yangi PIN-kod<input value={secret} onChange={e => setSecret(e.target.value.replace(/\D/g,'').slice(0,6))} type="password" inputMode="numeric" autoComplete="new-password" placeholder="4 yoki 6 raqam" className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-indigo-500"/></label> : <div><p className="mb-2 text-xs font-semibold text-slate-600">Yangi grafik kalit — nuqtalarni tartib bilan tanlang</p><PatternInput value={secret} onChange={setSecret}/></div>}
        {method === 'pin' ? <label className="block text-xs font-semibold text-slate-600">PIN-kodni tasdiqlash<input value={confirm} onChange={e => setConfirm(e.target.value.replace(/\D/g,'').slice(0,6))} type="password" inputMode="numeric" autoComplete="new-password" className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-indigo-500"/></label> : <div><p className="mb-2 text-xs font-semibold text-slate-600">Grafik kalitni qayta chizing</p><PatternInput value={confirm} onChange={setConfirm}/></div>}
        <label className="block text-xs font-semibold text-slate-600">Faolsizlikdan keyin avtomatik qulflash<select value={autoLock} onChange={e => { const v=e.target.value as AutoLock; setAutoLock(v); if(lock.enabled) lock.setAutoLock(v); }} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm"><option value="immediate">Darhol (faoliyatdan keyin)</option><option value="1">1 daqiqa</option><option value="5">5 daqiqa</option><option value="15">15 daqiqa</option></select></label>
        <button disabled={busy || !secret || !confirm} className="rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50">{busy ? 'Saqlanmoqda…' : lock.enabled ? 'Kodni o‘zgartirish' : 'Qulfni yoqish'}</button>
      </form>
      {lock.enabled && <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-4"><button type="button" onClick={lock.lock} className="rounded-xl border border-indigo-200 px-3 py-2 text-sm font-semibold text-indigo-700">Hozir qulflash</button><button type="button" disabled={busy || !lock.canUseBiometrics} onClick={biometricToggle} className="rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700 disabled:opacity-50">{lock.biometricEnabled ? 'Biometrikani o‘chirish' : 'Biometrikani sozlash'}</button><button type="button" onClick={() => { if (window.confirm('Ushbu qurilmadagi ilova qulfini o‘chirasizmi?')) lock.disable(); }} className="rounded-xl border border-rose-200 px-3 py-2 text-sm font-semibold text-rose-700">Qulfni o‘chirish</button></div>}
      {message && <p role="status" className="mt-3 text-sm text-indigo-700">{message}</p>}
      <p className="mt-3 text-xs leading-relaxed text-slate-500">Eslatma: grafik kalit uchun 1–9 raqamlarini nuqtalar tartibida kiriting. Brauzer xotirasi tozalansa, qulf sozlamasi yo‘qoladi. Kodni unutsangiz, ushbu qurilmadagi sayt ma’lumotlarini tozalash orqali qayta sozlash talab qilinishi mumkin.</p>
    </section>
  );
}
