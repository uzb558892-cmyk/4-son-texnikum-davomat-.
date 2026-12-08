import { useState } from 'react';
import { db } from '../services/supabase';
import Button from './Button';
import { THEMES, cacheTheme, cachedTheme, type SiteTheme } from '../utils/siteTheme';
import { errorMessage } from '../utils/format';

export default function ThemePicker() {
  const [value, setValue] = useState<SiteTheme>(cachedTheme());
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);

  async function save() {
    setSaving(true);
    setMsg(null);
    try {
      const { error } = await db().rpc('set_site_theme', { p_theme: value });
      if (error) throw error;
      cacheTheme(value);
      setMsg({ text: 'Saqlandi. Sahifa yangilanmoqda...', ok: true });
      setTimeout(() => window.location.reload(), 600);
    } catch (err) {
      setMsg({ text: errorMessage(err), ok: false });
      setSaving(false);
    }
  }

  return (
    <div className="card mt-4 p-5">
      <h2 className="mb-2 text-sm font-bold tracking-wide text-slate-800 uppercase">Sayt dizayni</h2>
      <p className="mb-3 text-xs text-slate-500">Tanlangan fasl foydalanuvchilarda keyingi kirishda avtomatik almashadi.</p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {THEMES.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setValue(t.id)}
            className={`rounded-xl border px-3 py-2.5 text-sm font-semibold ${
              value === t.id ? 'border-indigo-500 bg-indigo-50 text-indigo-800' : 'border-slate-200 bg-white text-slate-700'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>
      {msg && (
        <div
          className={`mt-3 rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
            msg.ok ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          {msg.text}
        </div>
      )}
      <div className="mt-4 flex justify-end">
        <Button onClick={save} disabled={saving}>
          {saving ? 'Saqlanmoqda...' : 'Saqlash'}
        </Button>
      </div>
    </div>
  );
}
