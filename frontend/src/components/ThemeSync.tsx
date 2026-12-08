import { useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { db } from '../services/supabase';
import { cacheTheme, cachedTheme, isTheme } from '../utils/siteTheme';

// Kirgandan keyin bazadagi faslni o'qiydi; farq qilsa, saqlab, sahifani bir marta yangilaydi.
export default function ThemeSync() {
  const { user } = useAuth();
  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    (async () => {
      try {
        const { data, error } = await db().from('settings').select('value').eq('key', 'site_theme').maybeSingle();
        if (error || !data || cancelled) return;
        const v = (data as { value: unknown }).value;
        if (isTheme(v) && v !== cachedTheme()) {
          cacheTheme(v);
          window.location.reload();
        }
      } catch {
        /* sozlama topilmasa, joriy dizayn qoladi */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user?.id]);
  return null;
}
