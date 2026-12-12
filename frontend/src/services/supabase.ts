import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export type Technikum = {
  id: string;
  name: string;
  organizationId: string;
  database: 'a' | 'b';
};

// 'database': a = hozirgi baza, b = yangi (ikkinchi) baza.
export const TECHNIKUMS: Technikum[] = [
  { id: '4', name: '4-son Texnikum', organizationId: '803f4384-0390-46f2-99a1-31758887cdb6', database: 'a' },
  { id: '3', name: '3-son Texnikum', organizationId: 'c394c3ce-82a1-4afb-83e7-d8932e1d460f', database: 'a' },
  { id: '1', name: '1-son Texnikum', organizationId: 'ed8326ea-d49d-4787-853d-9ae30af004be', database: 'b' },
  { id: '2', name: '2-son Texnikum', organizationId: '10cbab28-0348-4fc8-a465-70fce59f4184', database: 'b' }
];

const DATABASES = {
  a: {
    url: import.meta.env.VITE_SUPABASE_URL as string | undefined,
    anonKey: import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined
  },
  b: {
    url: import.meta.env.VITE_SUPABASE_URL_B as string | undefined,
    anonKey: import.meta.env.VITE_SUPABASE_ANON_KEY_B as string | undefined
  }
};

const STORAGE_KEY = 'selected_technikum';

export const availableTechnikums: Technikum[] = TECHNIKUMS
  .filter((t) => DATABASES[t.database].url && DATABASES[t.database].anonKey)
  .sort((x, y) => Number(x.id) - Number(y.id));

function fromUrl(): string | null {
  try { return new URLSearchParams(window.location.search).get('t'); } catch { return null; }
}

function fromStorage(): string | null {
  try { const v = localStorage.getItem(STORAGE_KEY); if (v) return v; } catch { /* ignore */ }
  try {
    const m = document.cookie.match(/(?:^|;\s*)selected_technikum=([^;]+)/);
    if (m) return decodeURIComponent(m[1]);
  } catch { /* ignore */ }
  try { if (window.name.startsWith('tk:')) return window.name.slice(3); } catch { /* ignore */ }
  return null;
}

function persist(id: string): void {
  try { localStorage.setItem(STORAGE_KEY, id); } catch { /* ignore */ }
  try { document.cookie = `${STORAGE_KEY}=${encodeURIComponent(id)}; path=/; max-age=31536000; SameSite=Lax`; } catch { /* ignore */ }
  try { window.name = `tk:${id}`; } catch { /* ignore */ }
}

function forget(): void {
  try { localStorage.removeItem(STORAGE_KEY); } catch { /* ignore */ }
  try { document.cookie = `${STORAGE_KEY}=; path=/; max-age=0; SameSite=Lax`; } catch { /* ignore */ }
  try { if (window.name.startsWith('tk:')) window.name = ''; } catch { /* ignore */ }
}

function readChoice(): Technikum | null {
  const urlId = fromUrl();
  const urlPick = availableTechnikums.find((t) => t.id === urlId);
  if (urlPick) { persist(urlPick.id); return urlPick; }
  const saved = availableTechnikums.find((t) => t.id === fromStorage());
  if (saved) return saved;
  return availableTechnikums.length === 1 ? availableTechnikums[0] : null;
}

export const selectedTechnikum: Technikum | null = readChoice();

export function selectTechnikum(id: string): void {
  persist(id);
  window.location.href = `/?t=${encodeURIComponent(id)}`;
}

export function clearTechnikum(): void {
  forget();
  window.location.href = '/';
}

const config = selectedTechnikum ? DATABASES[selectedTechnikum.database] : null;

export const supabase: SupabaseClient | null = config?.url && config?.anonKey
  ? createClient(config.url, config.anonKey, { auth: { persistSession: true, autoRefreshToken: true } })
  : null;

export function db(): SupabaseClient {
  if (!supabase) throw new Error('Texnikum tanlanmagan yoki Supabase sozlanmagan.');
  return supabase;
}
