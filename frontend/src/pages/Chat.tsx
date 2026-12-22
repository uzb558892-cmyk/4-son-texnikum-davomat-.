import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import PageHeader from '../components/PageHeader';
import Button from '../components/Button';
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

  const notify = (m: string, t: 'ok' | 'err' = 'ok') => {
    setToast({ m, t });
    setTimeout(() => setToast(null), 2500);
  };

  const loadMessages = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const rows = await chatService.list(120, activeOrganizationId);
      setMessages(rows);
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
      // Realtime ulanmasa ham qo'lda yangilash va yuborish ishlaydi
    }
    return () => {
      unsubscribe();
    };
  }, [loadMessages]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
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
    <div className="flex h-[calc(100vh-12rem)] min-h-[460px] flex-col">
      <PageHeader
        title="Umumiy chat"
        subtitle="Barcha foydalanuvchilar uchun tezkor xabar almashish xonasi"
      />

      <div className="card flex min-h-0 flex-1 flex-col overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-200/80 bg-slate-50/70 px-4 py-2.5 text-xs text-slate-600">
          <span>
            Jami xabarlar: <strong className="text-slate-900">{messages.length}</strong>
          </span>
          <button
            type="button"
            onClick={() => void loadMessages(false)}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-100"
          >
            Yangilash
          </button>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
          {loading ? (
            <div className="py-10 text-center text-sm text-slate-500">Xabarlar yuklanmoqda...</div>
          ) : messages.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-400">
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
                  <div className="mb-1 flex items-center gap-2 px-1 text-[11px] text-slate-500">
                    <span className="font-semibold text-slate-700">{mine ? 'Siz' : m.sender_name}</span>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                      {roleText}
                    </span>
                    <span>{formatDay(m.created_at)} {formatTime(m.created_at)}</span>
                  </div>

                  <div
                    className={cx(
                      'group relative max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm whitespace-pre-wrap break-words shadow-2xs sm:max-w-[70%]',
                      mine
                        ? 'bg-indigo-600 text-white rounded-tr-sm'
                        : 'bg-slate-100 text-slate-900 rounded-tl-sm'
                    )}
                  >
                    <div>{m.body}</div>
                    {canDelete(m) && (
                      <button
                        type="button"
                        onClick={() => void handleDelete(m.id)}
                        title="O'chirish"
                        className={cx(
                          'mt-1 block text-right text-[10px] opacity-75 hover:opacity-100',
                          mine ? 'text-indigo-100' : 'text-rose-600'
                        )}
                      >
                        O&apos;chirish
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
          <div ref={bottomRef} />
        </div>

        <form onSubmit={handleSend} className="flex items-end gap-2 border-t border-slate-200/80 bg-white p-3">
          <textarea
            rows={1}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Xabar yozing... (Enter — yuborish, Shift+Enter — yangi qator)"
            maxLength={2000}
            className="max-h-32 min-h-[42px] flex-1 resize-none rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
          />
          <Button type="submit" disabled={sending || !text.trim()}>
            {sending ? 'Yuborilmoqda...' : 'Yuborish'}
          </Button>
        </form>
      </div>

      {toast && <Toast message={toast.m} tone={toast.t} />}
    </div>
  );
}
