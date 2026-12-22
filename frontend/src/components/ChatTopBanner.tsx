import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useOrganization } from '../context/OrganizationContext';
import { chatService, parseMessageBody, type ChatMessage } from '../services/chatService';

interface BannerItem {
  id: string;
  senderName: string;
  preview: string;
}

export default function ChatTopBanner() {
  const { user } = useAuth();
  const { activeOrganizationId } = useOrganization();
  const location = useLocation();
  const navigate = useNavigate();

  const [banner, setBanner] = useState<BannerItem | null>(null);
  const lastSeenIdRef = useRef<string | null>(null);
  const initializedRef = useRef(false);
  const timerRef = useRef<number | null>(null);

  const clearHideTimer = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  const showBannerForMessage = useCallback(
    (msg: ChatMessage) => {
      if (!user) return;
      if (location.pathname === '/chat') return;
      if (msg.sender_id === user.id) return;

      const parsed = parseMessageBody(msg.body);
      const cleanPreview = parsed.text.replace(/\s+/g, ' ').trim() || 'Yangi xabar';

      setBanner({
        id: msg.id,
        senderName: msg.sender_name || 'Foydalanuvchi',
        preview: cleanPreview.slice(0, 110),
      });

      clearHideTimer();
      timerRef.current = window.setTimeout(() => {
        setBanner(null);
      }, 5000);
    },
    [location.pathname, user]
  );

  useEffect(() => {
    if (location.pathname === '/chat') {
      setBanner(null);
      clearHideTimer();
    }
  }, [location.pathname]);

  useEffect(() => {
    if (!user) return;
    initializedRef.current = false;

    const checkLatest = async () => {
      try {
        const rows = await chatService.list(1, activeOrganizationId);
        const latest = rows[rows.length - 1];
        if (!latest) return;

        if (!initializedRef.current) {
          lastSeenIdRef.current = latest.id;
          initializedRef.current = true;
          return;
        }

        if (latest.id !== lastSeenIdRef.current) {
          lastSeenIdRef.current = latest.id;
          showBannerForMessage(latest);
        }
      } catch {
        // Xatolik bo'lsa jim o'tkazib yuboramiz
      }
    };

    void checkLatest();

    let unsubscribe = () => {};
    try {
      unsubscribe = chatService.subscribe(() => {
        void checkLatest();
      });
    } catch {
      // Polling fallback ishlaydi
    }

    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void checkLatest();
      }
    }, 2000);

    return () => {
      unsubscribe();
      window.clearInterval(interval);
      clearHideTimer();
    };
  }, [activeOrganizationId, showBannerForMessage, user]);

  if (!banner) return null;

  return (
    <div className="pointer-events-none fixed inset-x-0 top-3 z-50 flex justify-center px-3 sm:px-6">
      <div
        role="button"
        tabIndex={0}
        onClick={() => {
          setBanner(null);
          clearHideTimer();
          navigate('/chat');
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setBanner(null);
            clearHideTimer();
            navigate('/chat');
          }
        }}
        className="pointer-events-auto flex w-full max-w-md cursor-pointer items-center gap-3 rounded-2xl border border-sky-200/90 bg-slate-900/95 px-3.5 py-2.5 text-white shadow-xl backdrop-blur-md transition-all duration-200 hover:bg-slate-900 active:scale-[0.99]"
      >
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#2aabee] text-sm font-bold text-white shadow-2xs">
          {banner.senderName.charAt(0).toUpperCase() || 'C'}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <span className="truncate text-xs font-bold text-sky-300">{banner.senderName}</span>
            <span className="shrink-0 rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-medium text-slate-200">
              Umumiy chat
            </span>
          </div>
          <p className="mt-0.5 line-clamp-1 text-[13px] text-slate-100">{banner.preview}</p>
        </div>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setBanner(null);
            clearHideTimer();
          }}
          aria-label="Bildirishnomani yopish"
          className="rounded-lg p-1 text-xs text-slate-400 hover:bg-white/10 hover:text-white"
        >
          ✕
        </button>
      </div>
    </div>
  );
}
