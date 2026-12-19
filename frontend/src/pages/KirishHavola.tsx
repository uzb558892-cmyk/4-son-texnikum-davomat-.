import { useEffect, useRef, useState } from 'react';
import { db } from '../services/supabase';

// Havola ochilganda kodni sayt o'zi (JavaScript bilan) tekshiradi.
export default function KirishHavola() {
  const [msg, setMsg] = useState('Kirilmoqda...');
  const [failed, setFailed] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const params = new URLSearchParams(window.location.search);
    const k = params.get('k');
    const p = params.get('p');
    const t = params.get('t');
    // Maxfiy kodni manzil satridan olib tashlaymiz
    window.history.replaceState(null, '', '/kirish-havola' + (t ? `?t=${encodeURIComponent(t)}` : ''));
    if (!k && !p) {
      setFailed(true);
      setMsg("Havola noto'g'ri.");
      return;
    }
    (async () => {
      try {
        let tokenHash = k;
        if (p) {
          const { data, error } = await db().functions.invoke('use-login-link', { body: { token: p } });
          if (error) throw error;
          tokenHash = (data as { token_hash?: string } | null)?.token_hash ?? null;
        }
        if (!tokenHash) throw new Error('kod yoq');
        try { localStorage.removeItem('cached_user_profile_v2'); } catch { /* ignore */ }
        const { error: vErr } = await db().auth.verifyOtp({ token_hash: tokenHash, type: 'magiclink' });
        if (vErr) throw vErr;
        window.location.replace('/');
      } catch {
        setFailed(true);
        setMsg("Havola yaroqsiz, bekor qilingan yoki eskirgan. Administratordan yangisini so'rang.");
      }
    })();
  }, []);

  return (
    <div className="flex min-h-screen items-center justify-center p-6">
      <div className={`max-w-sm rounded-2xl border bg-white p-6 text-center text-sm font-medium shadow ${failed ? 'border-rose-200 text-rose-800' : 'border-slate-200 text-slate-700'}`}>
        {msg}
        {failed && (
          <div className="mt-4">
            <a href="/login" className="font-semibold text-indigo-600 underline">Kirish sahifasi</a>
          </div>
        )}
      </div>
    </div>
  );
}
