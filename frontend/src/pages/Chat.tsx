import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import PageHeader from '../components/PageHeader';
import { Toast } from '../components/Feedback';
import { useAuth } from '../context/AuthContext';
import { useOrganization } from '../context/OrganizationContext';
import { chatService, type ChatMessage } from '../services/chatService';
import { ROLE_LABEL } from '../utils/constants';
import { cx, errorMessage } from '../utils/format';
import type { Role } from '../types';

function formatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('uz-UZ', { hour: '2-digit', minute: '2-digit' });
}

function formatDay(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('uz-UZ', { day: '2-digit', month: 'short' });
}

export default function Chat() {
  const { user } = useAuth();
  const { activeOrganizationId } = useOrganization();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [text, setText] = useState('');
  const [toast, setToast] = useState<{ m: string; t: 'ok' | 'err' } | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const prevCountRef = useRef(0);

  const notify = (m: string, t: 'ok' | 'err' = 'ok') => {
    setToast({ m, t });
    setTimeout(() => setToast(null), 2500);
  };

  const loadMessages = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const rows = await chatService.list(150, activeOrganizationId);
      setMessages((prev) => {
        const same =
          prev.length === rows.length &&
          prev.every((item, idx) => item.id === rows[idx]?.id && item.body === rows[idx]?.body);
        return same ? prev : rows;
      });
    } catch (e) {
      if (!silent) notify(errorMessage(e), 'err');
    } finally {
      if (!silent) setLoading(false);
    }
  }, [activeOrganizationId]);

  useEffect(() => {
    void loadMessages(false);

    let unsubscribe = () => {};
    try {
      unsubscribe = chatService.subscribe(() => {
        void loadMessages(true);
      });
    } catch {
      // Polling fallback ishlaydi
    }

    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void loadMessages(true);
      }
    }, 4000);

    return () => {
      unsubscribe();
      window.clearInterval(interval);
    };
  }, [loadMessages]);

  useEffect(() => {
    if (messages.length > prevCountRef.current) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
    prevCountRef.current = messages.length;
  }, [messages.length]);

  async function handleSend(e?: FormEvent) {
    if (e) e.preventDefault();
    if (!user || sending) return;
    const trimmed = text.trim();
    if (!trimmed) return;

    setSending(true);
    try {
      const created = await chatService.send({
        body: trimmed,
        senderId: user.id,
        senderName: user.full_name || user.email || 'Foydalanuvchi',
        senderRole: user.role,
        organizationId: activeOrganizationId,
      });
      setText('');
      setMessages((prev) => (prev.some((m) => m.id === created.id) ? prev : [...prev, created]));
      requestAnimationFrame(() => {
        bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
      });
    } catch (err) {
      notify(errorMessage(err), 'err');
    } finally {
      setSending(false);
    }
  }

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleSend();
    }
  }

  async function handleDelete(id: string) {
    try {
      await chatService.remove(id);
      setMessages((prev) => prev.filter((m) => m.id !== id));
      notify("Xabar o'chirildi");
    } catch (err) {
      notify(errorMessage(err), 'err');
    }
  }

  const canDelete = (m: ChatMessage) => !!user && (m.sender_id === user.id || user.role === 'admin');

  return (
    <div className="flex h-[calc(100dvh-9.5rem)] min-h-[420px] flex-col lg:h-[calc(100vh-11rem)]">
      <PageHeader
        title="Umumiy chat"
        subtitle="Barcha foydalanuvchilar uchun umumiy xabarlar (avtomatik yangilanadi)"
      />

      <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-[#e7eef6] shadow-sm">
        <div className="flex items-center justify-between border-b border-slate-200/80 bg-white/95 px-3.5 py-2.5 text-xs sm:text-sm text-slate-600 backdrop-blur-xs">
          <div className="flex items-center gap-2">
            <span className="inline-block h-2 w-2 rounded-full bg-emerald-500" />
            <span>
              Jonli chat • <strong className="text-slate-900">{messages.length}</strong> ta xabar
            </span>
          </div>
          <span className="text-[11px] sm:text-xs font-medium text-indigo-700 bg-indigo-50 px-2.5 py-0.5 rounded-full">
            Avto-yangilanish
          </span>
        </div>

        <div
          ref={listRef}
          className="flex-1 space-y-2.5 overflow-y-auto px-3 py-3.5 sm:px-5 sm:py-4"
        >
          {loading ? (
            <div className="py-12 text-center text-[15px] text-slate-500">Xabarlar yuklanmoqda...</div>
          ) : messages.length === 0 ? (
            <div className="mx-auto my-10 max-w-xs rounded-2xl bg-white/90 px-4 py-6 text-center text-[15px] text-slate-500 shadow-2xs">
              Hali xabar yo&apos;q. Birinchi bo&apos;lib yozing!
            </div>
          ) : (
            messages.map((m) => {
              const mine = m.sender_id === user?.id;
              const roleText = ROLE_LABEL[m.sender_role as Role] ?? m.sender_role;
              return (
                <div
                  key={m.id}
                  className={cx('flex flex-col', mine ? 'items-end' : 'items-start')}
                >
                  <div
                    className={cx(
                      'relative max-w-[88%] rounded-2xl px-3.5 py-2 shadow-2xs sm:max-w-[70%]',
                      mine
                        ? 'bg-[#2aabee] text-white rounded-br-xs'
                        : 'bg-white text-slate-900 rounded-bl-xs border border-slate-200/70'
                    )}
                  >
                    <div className="mb-1 flex flex-wrap items-center gap-1.5 text-xs">
                      <span className={cx('font-bold', mine ? 'text-white' : 'text-indigo-700')}>
                        {mine ? 'Siz' : m.sender_name}
                      </span>
                      <span
                        className={cx(
                          'rounded-full px-1.5 py-0.2 text-[10px] font-medium',
                          mine ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                        )}
                      >
                        {roleText}
                      </span>
                    </div>

                    <div className="text-[15px] leading-[1.45] whitespace-pre-wrap break-words">
                      {m.body}
                    </div>

                    <div
                      className={cx(
                        'mt-1 flex items-center justify-end gap-2 text-[11px]',
                        mine ? 'text-white/85' : 'text-slate-400'
                      )}
                    >
                      <span>{formatDay(m.created_at)} {formatTime(m.created_at)}</span>
                      {canDelete(m) && (
                        <button
                          type="button"
                          onClick={() => void handleDelete(m.id)}
                          className={cx(
                            'font-medium underline-offset-2 hover:underline',
                            mine ? 'text-white/90' : 'text-rose-600'
                          )}
                        >
                          O&apos;chirish
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
          <div ref={bottomRef} />
        </div>

        <form
          onSubmit={handleSend}
          className="flex items-end gap-2 border-t border-slate-200/90 bg-white px-3 py-2.5 sm:px-4"
        >
          <textarea
            rows={1}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Xabar yozing..."
            maxLength={2000}
            className="max-h-28 min-h-[44px] flex-1 resize-none rounded-2xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-[15px] leading-snug text-slate-900 placeholder:text-slate-400 focus:border-[#2aabee] focus:bg-white focus:outline-none"
          />
          <button
            type="submit"
            disabled={sending || !text.trim()}
            className={cx(
              'flex h-[44px] shrink-0 items-center justify-center rounded-2xl px-4 text-[15px] font-semibold text-white transition-colors',
              sending || !text.trim()
                ? 'bg-slate-300 text-slate-500 cursor-not-allowed'
                : 'bg-[#2aabee] hover:bg-[#2298d6] active:scale-[0.98]'
            )}
          >
            {sending ? '...' : 'Yuborish'}
          </button>
        </form>
      </div>

      {toast && <Toast message={toast.m} tone={toast.t} />}
    </div>
  );
}
