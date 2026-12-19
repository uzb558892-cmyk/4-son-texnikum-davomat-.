import { useEffect, useRef, useState } from 'react';
import { db } from '../services/supabase';

// Bir martalik havola: kodni sayt o'zi (JavaScript bilan) tekshiradi.
export default function KirishHavola() {
  const [msg, setMsg] = useState('Kirilmoqda...');
  const [failed, setFailed] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const params = new URLSearchParams(window.location.search);
    const k = params.get('k');
    const t = params.get('t');
    // Kodni manzil satridan olib tashlaymiz
    window.history.replaceState(null, '', '/kirish-havola' + (t ? `?t=${encodeURIComponent(t)}` : ''));
    if (!k) {
      setFailed(true);
      setMsg("Havola noto'g'ri.");
      return;
    }
    (async () => {
      try {
        try { localStorage.removeItem('cached_user_profile_v2'); } catch { /* ignore */ }
        const { error } = await db().auth.verifyOtp({ token_hash: k, type: 'magiclink' });
        if (error) throw error;
        window.location.replace('/');
      } catch {
        setFailed(true);
        setMsg("Havola eskirgan yoki allaqachon ishlatilgan. Administratordan yangisini so'rang.");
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
