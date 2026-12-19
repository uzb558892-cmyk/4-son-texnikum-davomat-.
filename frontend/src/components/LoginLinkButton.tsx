import { useState } from 'react';
import { db, selectedTechnikum } from '../services/supabase';
import Button from './Button';
import { errorMessage } from '../utils/format';

export default function LoginLinkButton({ userId }: { userId: string }) {
  const [link, setLink] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);

  async function make() {
    setBusy(true);
    setMsg(null);
    setLink('');
    try {
      const { data, error } = await db().functions.invoke('make-login-link', { body: { user_id: userId } });
      if (error) throw error;
      const k = (data as { token_hash?: string } | null)?.token_hash;
      if (!k) throw new Error('Kod olinmadi');
      const t = selectedTechnikum?.id ? `t=${encodeURIComponent(selectedTechnikum.id)}&` : '';
      setLink(`${window.location.origin}/kirish-havola?${t}k=${encodeURIComponent(k)}`);
    } catch (err) {
      setMsg({ text: errorMessage(err), ok: false });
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
      <div className="mb-2 text-xs font-semibold text-slate-700">Kirish havolasi (bir martalik)</div>
      <p className="mb-2 text-xs text-slate-500">
        Havola bir marta ishlaydi va taxminan bir soatdan keyin eskiradi. Faqat shu odamning o&apos;ziga yuboring.
      </p>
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
      <div className="flex gap-2">
        <Button type="button" onClick={make} disabled={busy}>
          {busy ? 'Yaratilmoqda...' : link ? 'Yangisini yaratish' : 'Havola yaratish'}
        </Button>
        {link && (
          <Button type="button" variant="secondary" onClick={copy}>
            Nusxalash
          </Button>
        )}
      </div>
    </div>
  );
}
