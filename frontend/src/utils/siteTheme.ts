export type SiteTheme = 'winter' | 'spring' | 'summer' | 'autumn';

export const THEMES: { id: SiteTheme; label: string }[] = [
  { id: 'winter', label: 'Qish' },
  { id: 'spring', label: 'Bahor' },
  { id: 'summer', label: 'Yoz' },
  { id: 'autumn', label: 'Kuz' }
];

const KEY = 'site_theme_v1';

export function isTheme(v: unknown): v is SiteTheme {
  return v === 'winter' || v === 'spring' || v === 'summer' || v === 'autumn';
}

export function cachedTheme(): SiteTheme {
  try {
    const v = localStorage.getItem(KEY);
    if (isTheme(v)) return v;
  } catch {
    /* e'tibor bermaymiz */
  }
  return 'winter';
}

export function cacheTheme(t: SiteTheme): void {
  try {
    localStorage.setItem(KEY, t);
  } catch {
    /* e'tibor bermaymiz */
  }
}

// Qish doim yuklangan (main.tsx). Boshqa fasllar uning ustidan ranglarni almashtiradi.
export async function loadThemeCss(t: SiteTheme): Promise<void> {
  if (t === 'spring') {
    // @ts-ignore css fayl
    await import('../theme-spring.css');
  } else if (t === 'summer') {
    // @ts-ignore css fayl
    await import('../theme-summer.css');
  } else if (t === 'autumn') {
    // @ts-ignore css fayl
    await import('../theme-autumn.css');
  }
}
