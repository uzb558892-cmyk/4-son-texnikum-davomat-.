import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type TouchEvent,
} from 'react';
import PageHeader from '../components/PageHeader';
import { Toast } from '../components/Feedback';
import { useAuth } from '../context/AuthContext';
import { useOrganization } from '../context/OrganizationContext';
import {
  chatService,
  makeSnippet,
  parseMessageBody,
  type ChatMessage,
  type PinMeta,
  type ReplyMeta,
} from '../services/chatService';
import { ROLE_LABEL } from '../utils/constants';
import { cx, errorMessage } from '../utils/format';
import type { Role } from '../types';

const SWIPE_TRIGGER_PX = 52;
const SWIPE_MAX_PX = 76;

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

interface SwipeBubbleProps {
  message: ChatMessage;
  mine: boolean;
  roleText: string;
  canDelete: boolean;
  replyTo: ReplyMeta | null;
  pinMeta: PinMeta | null;
  edited: boolean;
  text: string;
  onSelectReply: (meta: ReplyMeta) => void;
  onJumpToMessage: (id: string) => void;
  onCopyText: (text: string) => void;
  onStartEdit: (msg: ChatMessage, currentText: string) => void;
  onPinMessage: (msg: ChatMessage, currentText: string) => void;
  onDelete: (id: string) => void;
}

function SwipeBubble({
  message,
  mine,
  roleText,
  canDelete,
  replyTo,
  pinMeta,
  edited,
  text,
  onSelectReply,
  onJumpToMessage,
  onCopyText,
  onStartEdit,
  onPinMessage,
  onDelete,
}: SwipeBubbleProps) {
  const [offsetX, setOffsetX] = useState(0);
  const [swiping, setSwiping] = useState(false);
  const startXRef = useRef<number | null>(null);
  const startYRef = useRef<number | null>(null);
  const lockedHorizontalRef = useRef<boolean | null>(null);

  const buildReplyMeta = (): ReplyMeta => ({
    id: message.id,
    senderName: mine ? 'Siz' : message.sender_name,
    snippet: makeSnippet(text, 110),
  });

  function handleTouchStart(e: TouchEvent<HTMLDivElement>) {
    const touch = e.touches[0];
    if (!touch) return;
    startXRef.current = touch.clientX;
    startYRef.current = touch.clientY;
    lockedHorizontalRef.current = null;
    setSwiping(true);
  }

  function handleTouchMove(e: TouchEvent<HTMLDivElement>) {
    if (startXRef.current === null || startYRef.current === null) return;
    const touch = e.touches[0];
    if (!touch) return;
    const dx = touch.clientX - startXRef.current;
    const dy = touch.clientY - startYRef.current;
    if (lockedHorizontalRef.current === null) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      lockedHorizontalRef.current = Math.abs(dx) > Math.abs(dy) * 1.25;
    }
    if (!lockedHorizontalRef.current) return;
    setOffsetX(Math.max(0, Math.min(SWIPE_MAX_PX, dx)));
  }

  function finishTouch() {
    if (offsetX >= SWIPE_TRIGGER_PX) onSelectReply(buildReplyMeta());
    setSwiping(false);
    setOffsetX(0);
    startXRef.current = null;
    startYRef.current = null;
    lockedHorizontalRef.current = null;
  }

  const triggered = offsetX >= SWIPE_TRIGGER_PX;

  return (
    <div id={`msg-${message.id}`} className={cx('relative flex flex-col select-none', mine ? 'items-end' : 'items-start')}>
      <div
        className={cx(
          'pointer-events-none absolute top-1/2 -translate-y-1/2 flex h-8 w-8 items-center justify-center rounded-full transition-all duration-150',
          mine ? 'right-[calc(88%+8px)] sm:right-[calc(70%+10px)]' : 'left-1',
          offsetX > 8 ? 'opacity-100 scale-100' : 'opacity-0 scale-75',
          triggered ? 'bg-[#2aabee] text-white' : 'bg-white/90 text-slate-600 shadow-2xs'
        )}
        style={{ transform: `translateY(-50%) translateX(${Math.min(offsetX * 0.35, 24)}px)` }}
        aria-hidden
      >
        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M9 17l-5-5 5-5M4 12h11a5 5 0 015 5v1" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
      <div
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={finishTouch}
        onTouchCancel={finishTouch}
        style={{
          transform: offsetX > 0 ? `translateX(${offsetX}px)` : undefined,
          transition: swiping ? 'none' : 'transform 180ms ease-out',
        }}
        className={cx(
          'relative max-w-[93%] rounded-2xl px-3 py-2 shadow-2xs sm:max-w-[72%]',
          mine ? 'bg-[#2aabee] text-white rounded-br-xs' : 'bg-white text-slate-900 rounded-bl-xs border border-slate-200/70'
        )}
      >
        <div className="mb-1 flex items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className={cx('font-bold', mine ? 'text-white' : 'text-indigo-700')}>
              {mine ? 'Siz' : message.sender_name}
            </span>
            <span className={cx('rounded-full px-1.5 py-0.2 text-[10px] font-medium', mine ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600')}>
              {roleText}
            </span>
            {pinMeta && (
              <span className={cx('rounded-full px-1.5 py-0.2 text-[10px] font-semibold', mine ? 'bg-amber-300/30 text-amber-100' : 'bg-amber-100 text-amber-800')}>
                Qadalgan
              </span>
            )}
          </div>
          <button type="button" onClick={() => onSelectReply(buildReplyMeta())} className={cx('text-[11px] font-medium opacity-85 hover:opacity-100', mine ? 'text-white' : 'text-slate-500')}>
            Javob
          </button>
        </div>
        {replyTo && (
          <button
            type="button"
            onClick={() => onJumpToMessage(replyTo.id)}
            className={cx('mb-1.5 block w-full rounded-lg border-l-2 px-2.5 py-1 text-left text-xs transition-opacity hover:opacity-90', mine ? 'border-white bg-white/15 text-white' : 'border-[#2aabee] bg-slate-100 text-slate-700')}
          >
            <div className="font-semibold">{replyTo.senderName}</div>
            <div className="line-clamp-1 opacity-90">{replyTo.snippet}</div>
          </button>
        )}
        <div className="text-[15px] leading-[1.45] whitespace-pre-wrap break-words">{text}</div>
        <div className={cx('mt-1.5 flex flex-wrap items-center justify-end gap-x-2 gap-y-1 text-[10.5px]', mine ? 'text-white/85' : 'text-slate-400')}>
          {edited && <span className="italic opacity-90">tahrirlangan</span>}
          <span>{formatDay(message.created_at)} {formatTime(message.created_at)}</span>
          <button type="button" onClick={() => onCopyText(text)} className={cx('font-medium hover:underline', mine ? 'text-white/90' : 'text-slate-500')}>Nusxa</button>
          <button type="button" onClick={() => onPinMessage(message, text)} className={cx('font-medium hover:underline', mine ? 'text-white/90' : 'text-amber-700')}>Qadash</button>
          {mine && <button type="button" onClick={() => onStartEdit(message, text)} className={cx('font-medium hover:underline', mine ? 'text-white/90' : 'text-indigo-600')}>Tahrir</button>}
          {canDelete && <button type="button" onClick={() => onDelete(message.id)} className={cx('font-medium hover:underline', mine ? 'text-white/90' : 'text-rose-600')}>O&apos;chirish</button>}
        </div>
      </div>
    </div>
  );
}

export default function Chat() {
  const { user } = useAuth();
  const { activeOrganizationId } = useOrganization();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [text, setText] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [replyTo, setReplyTo] = useState<ReplyMeta | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [pinnedOverride, setPinnedOverride] = useState<PinMeta | null>(null);
  const [showScrollBottom, setShowScrollBottom] = useState(false);
  const [toast, setToast] = useState<{ m: string; t: 'ok' | 'err' } | null>(null);

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const prevCountRef = useRef(0);

  const notify = (m: string, t: 'ok' | 'err' = 'ok') => {
    setToast({ m, t });
    setTimeout(() => setToast(null), 2400);
  };

  const loadMessages = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const rows = await chatService.list(150, activeOrganizationId);
        setMessages((prev) => {
          const same = prev.length === rows.length && prev.every((item, idx) => item.id === rows[idx]?.id && item.body === rows[idx]?.body);
          return same ? prev : rows;
        });
      } catch (e) {
        if (!silent) notify(errorMessage(e), 'err');
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [activeOrganizationId]
  );

  useEffect(() => {
    void loadMessages(false);
    let unsubscribe = () => {};
    try {
      unsubscribe = chatService.subscribe(() => void loadMessages(true));
    } catch {}
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') void loadMessages(true);
    }, 1000);
    return () => {
      unsubscribe();
      window.clearInterval(interval);
    };
  }, [loadMessages]);

  useEffect(() => {
    if (messages.length > prevCountRef.current) bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    prevCountRef.current = messages.length;
  }, [messages.length]);

  const parsedList = useMemo(() => messages.map((m) => ({ message: m, parsed: parseMessageBody(m.body) })), [messages]);

  const activePin = useMemo<PinMeta | null>(() => {
    if (pinnedOverride) return pinnedOverride;
    for (let i = parsedList.length - 1; i >= 0; i -= 1) {
      const item = parsedList[i];
      if (item?.parsed.pinMeta) {
        return {
          id: item.parsed.pinMeta.id || item.message.id,
          senderName: item.parsed.pinMeta.senderName || item.message.sender_name,
          snippet: item.parsed.pinMeta.snippet || makeSnippet(item.parsed.text, 100),
        };
      }
    }
    return null;
  }, [parsedList, pinnedOverride]);

  const filteredList = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return parsedList;
    return parsedList.filter(({ message, parsed }) => parsed.text.toLowerCase().includes(q) || message.sender_name.toLowerCase().includes(q));
  }, [parsedList, searchQuery]);

  const handleScrollList = () => {
    const el = listRef.current;
    if (!el) return;
    setShowScrollBottom(el.scrollHeight - el.scrollTop - el.clientHeight > 180);
  };

  const handleSelectReply = useCallback((meta: ReplyMeta) => {
    setEditingId(null);
    setReplyTo(meta);
    requestAnimationFrame(() => inputRef.current?.focus());
  }, []);

  const handleJumpToMessage = useCallback((targetId: string) => {
    const el = document.getElementById(`msg-${targetId}`);
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.classList.add('ring-2', 'ring-[#2aabee]/70', 'rounded-2xl');
    window.setTimeout(() => el.classList.remove('ring-2', 'ring-[#2aabee]/70', 'rounded-2xl'), 1200);
  }, []);

  const handleCopyText = useCallback(async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      notify('Matn nusxalandi');
    } catch {
      notify("Nusxalab bo'lmadi", 'err');
    }
  }, []);

  const handleStartEdit = useCallback((msg: ChatMessage, currentText: string) => {
    setReplyTo(null);
    setEditingId(msg.id);
    setText(currentText);
    requestAnimationFrame(() => inputRef.current?.focus());
  }, []);

  const handlePinMessage = useCallback(
    async (msg: ChatMessage, currentText: string) => {
      if (!user) return;
      const meta: PinMeta = { id: msg.id, senderName: msg.sender_name, snippet: makeSnippet(currentText, 100) };
      setPinnedOverride(meta);
      try {
        await chatService.send({
          body: `📌 Qadalgan xabar: "${meta.snippet}" (${meta.senderName})`,
          senderId: user.id,
          senderName: user.full_name || user.email || 'Foydalanuvchi',
          senderRole: user.role,
          organizationId: activeOrganizationId,
          pinMeta: meta,
        });
        notify("Xabar yuqoriga qadab qo'yildi");
        await loadMessages(true);
      } catch (err) {
        notify(errorMessage(err), 'err');
      }
    },
    [activeOrganizationId, loadMessages, user]
  );

  async function handleSend(e?: FormEvent) {
    if (e) e.preventDefault();
    if (!user || sending) return;
    const trimmed = text.trim();
    if (!trimmed) return;
    setSending(true);
    try {
      if (editingId) {
        const updated = await chatService.updateBody(editingId, trimmed);
        setMessages((prev) => prev.map((m) => (m.id === editingId ? updated : m)));
        setEditingId(null);
        setText('');
        notify('Xabar tahrirlandi');
      } else {
        const created = await chatService.send({
          body: trimmed,
          senderId: user.id,
          senderName: user.full_name || user.email || 'Foydalanuvchi',
          senderRole: user.role,
          organizationId: activeOrganizationId,
          replyTo,
        });
        setText('');
        setReplyTo(null);
        setMessages((prev) => (prev.some((m) => m.id === created.id) ? prev : [...prev, created]));
        requestAnimationFrame(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }));
      }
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
      if (replyTo?.id === id) setReplyTo(null);
      if (editingId === id) { setEditingId(null); setText(''); }
      if (activePin?.id === id) setPinnedOverride(null);
      notify("Xabar o'chirildi");
    } catch (err) {
      notify(errorMessage(err), 'err');
    }
  }

  const canDelete = (m: ChatMessage) => !!user && (m.sender_id === user.id || user.role === 'admin');

  return (
    <div className="flex h-[calc(100dvh-9.5rem)] min-h-[430px] flex-col lg:h-[calc(100vh-11rem)]">
      <PageHeader title="Umumiy chat" subtitle="Surib javob bering • 1s avtomatik yangilanish" />
      <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-[#e7eef6] shadow-sm">
        <div className="flex items-center justify-between gap-2 border-b border-slate-200/80 bg-white/95 px-3.5 py-2.5 text-xs sm:text-sm text-slate-600">
          <div className="flex min-w-0 items-center gap-2">
            <span className="inline-block h-2 w-2 shrink-0 rounded-full bg-emerald-500" />
            <span className="truncate">Jonli chat • <strong className="text-slate-900">{messages.length}</strong> ta</span>
          </div>
          <button
            type="button"
            onClick={() => setSearchOpen((prev) => { if (prev) setSearchQuery(''); return !prev; })}
            className={cx('rounded-full px-2.5 py-1 text-xs font-medium transition-colors', searchOpen ? 'bg-[#2aabee] text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200')}
          >
            {searchOpen ? 'Yopish' : 'Qidiruv'}
          </button>
        </div>
        {searchOpen && (
          <div className="border-b border-slate-200/80 bg-white px-3.5 py-2">
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Xabar yoki ism bo'yicha qidiring..."
              className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-1.5 text-[14px] text-slate-900 placeholder:text-slate-400 focus:border-[#2aabee] focus:bg-white focus:outline-none"
            />
          </div>
        )}
        {activePin && (
          <div className="flex items-center justify-between gap-2 border-b border-amber-200/80 bg-amber-50/95 px-3.5 py-2 text-xs">
            <button type="button" onClick={() => handleJumpToMessage(activePin.id)} className="min-w-0 flex-1 border-l-2 border-amber-500 pl-2.5 text-left">
              <div className="font-semibold text-amber-900">Qadalgan xabar • {activePin.senderName}</div>
              <div className="truncate text-amber-800">{activePin.snippet}</div>
            </button>
            <button type="button" onClick={() => setPinnedOverride(null)} className="rounded-lg px-2 py-1 text-xs font-medium text-amber-700 hover:bg-amber-200/60">✕</button>
          </div>
        )}
        <div ref={listRef} onScroll={handleScrollList} className="flex-1 space-y-2.5 overflow-x-hidden overflow-y-auto px-3 py-3.5 sm:px-5 sm:py-4">
          {loading ? (
            <div className="py-12 text-center text-[15px] text-slate-500">Xabarlar yuklanmoqda...</div>
          ) : filteredList.length === 0 ? (
            <div className="mx-auto my-10 max-w-xs rounded-2xl bg-white/90 px-4 py-6 text-center text-[15px] text-slate-500">
              {searchQuery.trim() ? "Qidiruv bo'yicha xabar topilmadi." : "Hali xabar yo'q. Birinchi bo'lib yozing!"}
            </div>
          ) : (
            filteredList.map(({ message, parsed }) => (
              <SwipeBubble
                key={message.id}
                message={message}
                mine={message.sender_id === user?.id}
                roleText={ROLE_LABEL[message.sender_role as Role] ?? message.sender_role}
                canDelete={canDelete(message)}
                replyTo={parsed.replyTo}
                pinMeta={parsed.pinMeta}
                edited={parsed.edited}
                text={parsed.text}
                onSelectReply={handleSelectReply}
                onJumpToMessage={handleJumpToMessage}
                onCopyText={(val) => void handleCopyText(val)}
                onStartEdit={handleStartEdit}
                onPinMessage={(msg, curText) => void handlePinMessage(msg, curText)}
                onDelete={(id) => void handleDelete(id)}
              />
            ))
          )}
          <div ref={bottomRef} />
        </div>
        {showScrollBottom && (
          <button type="button" onClick={() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' })} aria-label="Pastga tushish" className="absolute bottom-20 right-4 z-10 flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 shadow-md hover:bg-slate-50">↓</button>
        )}
        <div className="border-t border-slate-200/90 bg-white">
          {(replyTo || editingId) && (
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/90 px-3.5 py-2 text-xs">
              {editingId ? (
                <div className="min-w-0 flex-1 border-l-2 border-indigo-500 pl-2.5 text-left">
                  <div className="font-semibold text-indigo-700">Xabarni tahrirlash</div>
                  <div className="truncate text-slate-500">Matnni o&apos;zgartirib Saqlashni bosing</div>
                </div>
              ) : (
                replyTo && (
                  <button type="button" onClick={() => handleJumpToMessage(replyTo.id)} className="min-w-0 flex-1 border-l-2 border-[#2aabee] pl-2.5 text-left">
                    <div className="font-semibold text-[#2aabee]">Javob: {replyTo.senderName}</div>
                    <div className="truncate text-slate-600">{replyTo.snippet}</div>
                  </button>
                )
              )}
              <button type="button" onClick={() => { setReplyTo(null); setEditingId(null); setText(''); }} className="rounded-lg px-2 py-1 text-xs font-medium text-slate-500 hover:bg-slate-200/70">✕</button>
            </div>
          )}
          <form onSubmit={handleSend} className="flex items-end gap-2 px-3 py-2.5 sm:px-4">
            <textarea
              ref={inputRef}
              rows={1}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={editingId ? 'Tahrirlangan matn...' : replyTo ? `${replyTo.senderName}ga javob yozing...` : 'Xabar yozing...'}
              maxLength={2000}
              className="max-h-28 min-h-[44px] flex-1 resize-none rounded-2xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-[15px] leading-snug text-slate-900 placeholder:text-slate-400 focus:border-[#2aabee] focus:bg-white focus:outline-none"
            />
            <button
              type="submit"
              disabled={sending || !text.trim()}
              className={cx('flex h-[44px] shrink-0 items-center justify-center rounded-2xl px-4 text-[15px] font-semibold text-white transition-colors', sending || !text.trim() ? 'bg-slate-300 text-slate-500 cursor-not-allowed' : 'bg-[#2aabee] hover:bg-[#2298d6] active:scale-[0.98]')}
            >
              {sending ? '...' : editingId ? 'Saqlash' : 'Yuborish'}
            </button>
          </form>
        </div>
      </div>
      {toast && <Toast message={toast.m} tone={toast.t} />}
    </div>
  );
}
