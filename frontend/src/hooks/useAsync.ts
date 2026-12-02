import { useCallback, useEffect, useRef, useState } from 'react';
import { errorMessage } from '../utils/format';

/** Tezkor kesh: kalit bo'yicha oxirgi ma'lumotni saqlaydi (faqat xotirada). */
const asyncCache = new Map<string, unknown>();

/** Chiqishda (signOut) chaqiriladi: barcha keshni tozalaydi. */
export function clearAsyncCache() {
  asyncCache.clear();
}

type AsyncOptions = { cacheKey?: string };

/** Asinxron so'rovni yuklash holati va xatosi bilan boshqaradi. */
export function useAsync<T>(fn: () => Promise<T>, deps: unknown[], options?: AsyncOptions) {
  const cacheKey = options?.cacheKey;
  const [data, setData] = useState<T | null>(() =>
    cacheKey && asyncCache.has(cacheKey) ? (asyncCache.get(cacheKey) as T) : null
  );
  const [loading, setLoading] = useState(() => !(cacheKey && asyncCache.has(cacheKey)));
  const [error, setError] = useState<string | null>(null);
  const seq = useRef(0);
  const hasLoadedOnce = useRef(false);

  const run = useCallback(() => {
    const id = ++seq.current;
    if (cacheKey) {
      if (asyncCache.has(cacheKey)) {
        // Eski ma'lumotni darhol ko'rsat, yangisi fonda keladi
        setData(asyncCache.get(cacheKey) as T);
        setLoading(false);
      } else {
        // Boshqa texnikum ma'lumoti ko'rinib qolmasin
        setData(null);
        setLoading(true);
      }
    } else if (!hasLoadedOnce.current) {
      setLoading(true);
    }
    setError(null);
    fn()
      .then((r) => {
        if (id === seq.current) {
          hasLoadedOnce.current = true;
          if (cacheKey) asyncCache.set(cacheKey, r);
          setData(r);
        }
      })
      .catch((e) => id === seq.current && setError(errorMessage(e)))
      .finally(() => id === seq.current && setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, cacheKey]);

  useEffect(() => {
    run();
  }, [run]);

  return { data, loading, error, reload: run, setData };
}
