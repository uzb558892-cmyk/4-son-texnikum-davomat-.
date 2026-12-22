import { createRoot } from 'react-dom/client';
import OfflineBar from './OfflineBar';
import { startSync } from './queue';

if (typeof window !== 'undefined') {
  if ('serviceWorker' in navigator && import.meta.env.PROD) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js').catch(() => undefined);
    });
  }
  const host = document.createElement('div');
  host.id = 'offline-bar-root';
  document.body.appendChild(host);
  createRoot(host).render(<OfflineBar />);
  startSync();
}
