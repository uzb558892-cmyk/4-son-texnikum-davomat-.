import { useSyncExternalStore } from 'react';
import { clearFailed, getSnapshot, subscribe, syncQueue } from './queue';

export default function OfflineBar() {
  const s = useSyncExternalStore(subscribe, getSnapshot);
  if (s.online && s.pending === 0 && s.failed === 0) return null;
  const bad = s.failed > 0;
  return (
    <div
      className={`fixed bottom-16 left-2 right-2 z-[60] rounded-xl border px-3 py-2 text-xs font-medium shadow-lg ${
        bad ? 'border-rose-200 bg-rose-50 text-rose-800' : 'border-amber-200 bg-amber-50 text-amber-900'
      }`}
    >
      {!s.online && <div>Internet yo&apos;q. Davomat telefonda saqlanadi.</div>}
      {s.pending > 0 && <div>Yuborilmagan: {s.pending} ta belgi{s.syncing ? ' (yuborilmoqda...)' : ''}</div>}
      {bad && <div>Yuborilmadi: {s.failedText}</div>}
      <div className="mt-1 flex gap-2">
        {s.pending > 0 && s.online && !s.syncing && (
          <button type="button" onClick={() => void syncQueue()} className="rounded-lg border border-amber-300 bg-white px-2.5 py-1 font-semibold">
            Hozir yuborish
          </button>
        )}
        {bad && (
          <button type="button" onClick={clearFailed} className="rounded-lg border border-rose-300 bg-white px-2.5 py-1 font-semibold">
            Tushunarli
          </button>
        )}
      </div>
    </div>
  );
}
