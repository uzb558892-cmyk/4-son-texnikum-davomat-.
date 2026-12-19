import { useEffect, useState } from 'react';
import { db, selectedTechnikum } from '../services/supabase';
import Button from './Button';
import { errorMessage } from '../utils/format';

type Status = { exists: boolean; active: boolean; created_at?: string; last_used_at?: string | null; use_count?: number };

async function readErr(err: unknown): Promise<string> {
  try {
    const r = (err as { context?: Response }).context;
    if (r) {
      const j = await r.json();
      if (j?.error?.message) return String(j.error.message);
    }
  } catch { /* ignore */ }
  return errorMessage(err);
}

async function manage(action: 'create' | 'revoke' | 'status', userId: string) {
  const { data, error } = await db().functions.invoke('manage-login-link', { body: { action, user_id: userId } });
  if (error) throw error;
  return data as Record<string, unknown>;
}

function fmt(v?: string | null): string {
  if (!v) return '—';
  try { return new Date(v).toLocaleString('uz-UZ', { timeZone: 'Asia/Tashkent' }); } catch { return v; }
}

export default function LoginLinkButton({ userId }: { userId: string }) {
  const [status, setStatus] = useState<Status | null>(null);
  const [link, setLink] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);

  async function refresh() {
    try {
      setStatus((await manage('status', userId)) as unknown as Status);
    } catch { /* ignore */ }
  }

  useEffect(() => {
    setLink('');
    setMsg(null);
    setStatus(null);
    refresh();
  }, [userId]);

  async function make() {
    setBusy(true);
    setMsg(null);
    try {
      const d = await manage('create', userId);
      const token = d.token as string | undefined;
      if (!token) throw new Error('Havola olinmadi');
      const t = selectedTechnikum?.id ? `t=${encodeURIComponent(selectedTechnikum.id)}&` : '';
      setLink(`${window.location.origin}/kirish-havola?${t}p=${encodeURIComponent(token)}`);
      await refresh();
    } catch (err) {
      setMsg({ text: await readErr(err), ok: false });
    } finally {
      setBusy(false);
    }
  }

  async function revoke() {
    setBusy(true);
    setMsg(null);
    try {
      await manage('revoke', userId);
      setLink('');
      setMsg({ text: 'Havola bekor qilindi. Endi ishlamaydi.', ok: true });
      await refresh();
    } catch (err) {
      setMsg({ text: await readErr(err), ok: false });
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setMsg({ text: 'Nusxalandi', ok: true });
    } catch {
      setMsg({ text: "Nusxalab bo'lmadi. Havolani qo'lda belgilab nusxalang.", ok: false });
    }
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3">
      <div className="mb-1 text-xs font-semibold text-slate-700">Doimiy kirish havolasi</div>
      <p className="mb-2 text-xs text-slate-500">
        Havolani bosgan odam parolsiz shu hisobga kiradi. Faqat shu odamning o&apos;ziga shaxsiy chatda yuboring.
        Havola yaratilganda ko&apos;rinadi, keyin qayta ko&apos;rsatilmaydi. Yangisini yaratsangiz, eskisi ishlamay qoladi.
      </p>
      {status?.exists && (
        <div className="mb-2 text-xs text-slate-600">
          Holati: <b>{status.active ? 'faol' : 'bekor qilingan'}</b> · Yaratilgan: {fmt(status.created_at)} · Oxirgi kirish:{' '}
          {fmt(status.last_used_at)} · Kirishlar: {status.use_count ?? 0}
        </div>
      )}
      {link && (
        <input
          readOnly
          value={link}
          onFocus={(e) => e.currentTarget.select()}
          className="field-input mb-2 w-full text-xs"
        />
      )}
      {msg && (
        <div className={`mb-2 text-xs font-medium ${msg.ok ? 'text-emerald-700' : 'text-rose-700'}`}>{msg.text}</div>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="button" onClick={make} disabled={busy}>
          {busy ? 'Kuting...' : status?.active ? 'Yangisini yaratish' : 'Havola yaratish'}
        </Button>
        {link && (
          <Button type="button" variant="secondary" onClick={copy}>
            Nusxalash
          </Button>
        )}
        {status?.active && (
          <Button type="button" variant="secondary" onClick={revoke} disabled={busy}>
            Bekor qilish
          </Button>
        )}
      </div>
    </div>
  );
}
