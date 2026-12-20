import { useState } from 'react';
import { useAppLock } from '../context/AppLockContext';
import PatternInput from './PatternInput';

export default function AppLockScreen() {
  const lock = useAppLock();
  const [secret, setSecret] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  if (!lock.locked) return null;
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setMessage('');
    try {
      const ok = await lock.unlock(secret);
      setSecret('');
      if (!ok) setMessage('Kod noto‘g‘ri yoki vaqtincha kutish talab qilinadi.');
    } finally { setBusy(false); }
  }
  async function biometric() {
    setBusy(true);
    setMessage('');
    try {
      const ok = await lock.unlockBiometric();
      if (!ok) {
        setMessage('Biometrik tekshiruv rad etildi. Qayta urinib ko‘ring yoki PIN kiriting.');
      }
    } catch (error) {
      console.error('Biometric error:', error);
      setMessage(error instanceof Error ? error.message : 'Biometrik xatolik yuz berdi.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[10000] flex min-h-screen items-center justify-center bg-slate-950 px-5 py-8 text-white">
      <div className="w-full max-w-sm rounded-3xl border border-white/10 bg-slate-900 p-7 text-center shadow-2xl">
        <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-indigo-500/15 text-amber-300">
          <svg viewBox="0 0 24 24" className="h-8 w-8" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg>
        </div>
        <p className="text-xs font-bold uppercase tracking-[.2em] text-indigo-300">4-SON TEXNIKUM</p>
        <h1 className="mt-2 text-2xl font-extrabold">Ilova qulflangan</h1>
        <p className="mt-2 text-sm text-slate-400">Davom etish uchun qurilma qulfini oching.</p>
        <form onSubmit={submit} className="mt-6 space-y-3">
          {lock.method === 'pin' ? <input autoFocus value={secret} onChange={e => setSecret(e.target.value.replace(/\D/g, '').slice(0, 6))} type="password" inputMode="numeric" autoComplete="off" placeholder="PIN-kodni kiriting" className="w-full rounded-xl border border-white/15 bg-slate-800 px-4 py-3 text-center text-lg tracking-[.3em] text-white outline-none focus:border-indigo-400" /> : <div className="rounded-xl bg-white p-2"><PatternInput value={secret} onChange={setSecret}/></div>}
          <button disabled={busy || !secret} className="w-full rounded-xl bg-indigo-500 px-4 py-3 font-bold text-white disabled:opacity-50">{busy ? 'Tekshirilmoqda…' : 'Qulfni ochish'}</button>
        </form>
        {lock.biometricEnabled && lock.canUseBiometrics && <button disabled={busy} onClick={biometric} className="mt-3 w-full rounded-xl border border-white/15 px-4 py-3 text-sm font-semibold text-indigo-200 disabled:opacity-50">Biometrik orqali ochish</button>}
        {message && <p role="alert" className="mt-4 text-sm text-rose-300">{message}</p>}
        <p className="mt-5 text-xs text-slate-500">Hisobingizdan chiqilmagan. Qulf faqat ushbu qurilmaga tegishli.</p>
      </div>
    </div>
  );
}
