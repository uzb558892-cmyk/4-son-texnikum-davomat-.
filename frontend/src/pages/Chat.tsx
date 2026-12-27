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
import { Toast } from '../components/Feedback';
import { useAuth } from '../context/AuthContext';
import { useOrganization } from '../context/OrganizationContext';
import {
  chatService,
  makeSnippet,
  parseMessageBody,
  SUPPORTED_REACTIONS,
  type ChatMessage,
  type PinMeta,
  type ReactionEmoji,
  type ReplyMeta,
} from '../services/chatService';
import { ROLE_LABEL } from '../utils/constants';
import { cx, errorMessage } from '../utils/format';
import type { Role } from '../types';

const SWIPE_TRIGGER_PX = 52;
const SWIPE_MAX_PX = 72;

function formatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('uz-UZ', { hour: '2-digit', minute: '2-digit' });
}

interface BubbleProps {
  message: ChatMessage;
  mine: boolean;
  roleText: string;
  canDelete: boolean;
  replyTo: ReplyMeta | null;
  pinMeta: PinMeta | null;
  edited: boolean;
  reactions: Record<ReactionEmoji, number>;
  text: string;
  onSelectReply: (meta: ReplyMeta) => void;
  onJumpToMessage: (id: string) => void;
  onToggleReaction: (msg: ChatMessage, emoji: ReactionEmoji) => void;
  onCopyText: (text: string) => void;
  onStartEdit: (msg: ChatMessage, currentText: string) => void;
  onPinMessage: (msg: ChatMessage, currentText: string) => void;
  onDelete: (id: string) => void;
}

function Bubble({
  message,
  mine,
  roleText,
  canDelete,
  replyTo,
  pinMeta,
  edited,
  reactions,
  text,
  onSelectReply,
  onJumpToMessage,
  onToggleReaction,
  onCopyText,
  onStartEdit,
  onPinMessage,
  onDelete,
}: BubbleProps) {
  const [offsetX, setOffsetX] = useState(0);
  const [swiping, setSwiping] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const startXRef = useRef<number | null>(null);
  const startYRef = useRef<number | null>(null);
  const lockedHorizontalRef = useRef<boolean | null>(null);

  const activeReactions = useMemo(
    () => SUPPORTED_REACTIONS.filter((emoji) => (reactions[emoji] ?? 0) > 0),
    [reactions]
  );

  const buildReplyMeta = (): ReplyMeta => ({
    id: message.id,
    senderName: mine ? 'Siz' : message.sender_name,
    snippet: makeSnippet(text, 100),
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

  return (
    <div
      id={`msg-${message.id}`}
      className={cx('group relative flex flex-col select-none', mine ? 'items-end' : 'items-start')}
    >
      <div
        className={cx(
          'pointer-events-none absolute top-1/2 -translate-y-1/2 flex h-7 w-7 items-center justify-center rounded-full text-xs transition-opacity duration-150',
          mine ? 'right-[calc(86%+8px)] sm:right-[calc(68%+10px)]' : 'left-1',
          offsetX > 10 ? 'opacity-100 bg-[#2aabee] text-white' : 'opacity-0'
        )}
        style={{ transform: `translateY(-50%) translateX(${Math.min(offsetX * 0.3, 18)}px)` }}
        aria-hidden
      >
        ↩
      </div>

      {pickerOpen && (
        <div
          className={cx(
            'mb-1.5 flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2 py-1 shadow-sm',
            mine ? 'self-end' : 'self-start'
          )}
        >
          {SUPPORTED_REACTIONS.map((emoji) => {
            const active = (reactions[emoji] ?? 0) > 0;
            return (
              <button
                key={emoji}
                type="button"
                onClick={() => {
                  onToggleReaction(message, emoji);
                  setPickerOpen(false);
                }}
                className={cx(
                  'flex h-7 w-7 items-center justify-center rounded-full text-sm transition-transform active:scale-90',
                  active ? 'bg-sky-100 ring-1 ring-[#2aabee]' : 'hover:bg-slate-100'
                )}
              >
                {emoji}
              </button>
            );
          })}
        </div>
      )}

      <div
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={finishTouch}
        onTouchCancel={finishTouch}
        style={{
          transform: offsetX > 0 ? `translateX(${offsetX}px)` : undefined,
          transition: swiping ? 'none' : 'transform 160ms ease-out',
        }}
        className={cx(
          'w-fit max-w-[86%] rounded-2xl px-3.5 py-2.5 shadow-2xs sm:max-w-[68%]',
          mine
            ? 'bg-[#2aabee] text-white rounded-br-xs'
            : 'bg-white text-slate-900 rounded-bl-xs border border-slate-200/80'
        )}
      >
        <div className="mb-1 flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-1.5">
            <span className={cx('truncate text-xs font-bold', mine ? 'text-white' : 'text-indigo-700')}>
              {mine ? 'Siz' : message.sender_name}
            </span>
            <span
              className={cx(
                'shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-medium leading-none',
                mine ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-500'
              )}
            >
              {roleText}
            </span>
          </div>
          <button
            type="button"
            onClick={() => onSelectReply(buildReplyMeta())}
            className={cx(
              'shrink-0 text-[11px] font-medium opacity-80 hover:opacity-100',
              mine ? 'text-white' : 'text-slate-500'
            )}
          >
            Javob
          </button>
        </div>

        {pinMeta && (
          <div
            className={cx(
              'mb-1.5 rounded-lg px-2 py-1 text-[11px] font-medium',
              mine ? 'bg-white/15 text-amber-100' : 'bg-amber-50 text-amber-800 border border-amber-200/70'
            )}
          >
            📌 {pinMeta.snippet}
          </div>
        )}

        {replyTo && (
          <button
            type="button"
            onClick={() => onJumpToMessage(replyTo.id)}
            className={cx(
              'mb-1.5 block w-full rounded-lg border-l-2 px-2.5 py-1 text-left text-xs',
              mine
                ? 'border-white bg-white/15 text-white'
                : 'border-[#2aabee] bg-slate-100 text-slate-700'
            )}
          >
            <div className="font-semibold">{replyTo.senderName}</div>
            <div className="line-clamp-1 opacity-90">{replyTo.snippet}</div>
          </button>
        )}

        <div className="text-[15px] leading-[1.45] whitespace-pre-wrap break-words">{text}</div>

        {activeReactions.length > 0 && (
          <div className="mt-1.5 flex flex-wrap items-center gap-1">
            {activeReactions.map((emoji) => (
              <button
                key={emoji}
                type="button"
                onClick={() => onToggleReaction(message, emoji)}
                className={cx(
                  'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold leading-none transition-colors',
                  mine
                    ? 'bg-white/25 text-white hover:bg-white/35'
                    : 'bg-sky-50 text-[#1d8ac7] border border-sky-200/80 hover:bg-sky-100'
                )}
              >
                <span>{emoji}</span>
                <span>{reactions[emoji]}</span>
              </button>
            ))}
          </div>
        )}

        <div
          className={cx(
            'mt-1 flex items-center justify-end gap-2 text-[10.5px] leading-none',
            mine ? 'text-white/80' : 'text-slate-400'
          )}
        >
          {edited && <span>tahrirlangan</span>}
          <span>{formatTime(message.created_at)}</span>
        </div>
      </div>

      <div className="mt-1 flex items-center gap-2.5 px-1 text-[10.5px] text-slate-500">
        <button
          type="button"
          onClick={() => setPickerOpen((prev) => !prev)}
          className={cx(
            'rounded-full px-1.5 py-0.5 font-medium transition-colors',
            pickerOpen ? 'bg-sky-100 text-[#1d8ac7]' : 'hover:bg-slate-200/70 hover:text-slate-800'
          )}
        >
          + Reaksiya
        </button>
        <button type="button" onClick={() => onCopyText(text)} className="hover:text-slate-800">
          Nusxa
        </button>
        <button type="button" onClick={() => onPinMessage(message, text)} className="hover:text-amber-700">
          Qadash
        </button>
        {mine && (
          <button type="button" onClick={() => onStartEdit(message, text)} className="hover:text-indigo-700">
            Tahrir
          </button>
        )}
        {canDelete && (
          <button type="button" onClick={() => onDelete(message.id)} className="text-rose-600 hover:underline">
            O&apos;chirish
          </button>
        )}
      </div>
    </div>
  );
}

export default function Chat() {
  const { user } = useAuth();
  const { activeOrganizationId } = useOrganization();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [limit, setLimit] = useState(100);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [sending, setSending] = useState(false);
  const [text, setText] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [replyTo, setReplyTo] = useState<ReplyMeta | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [pinnedOverride, setPinnedOverride] = useState<PinMeta | null>(null);
  const pendingBodiesRef = useRef<Record<string, { body: string; until: number }>>({});
  const [showScrollBottom, setShowScrollBottom] = useState(false);
  const [toast, setToast] = useState<{ m: string; t: 'ok' | 'err' } | null>(null);

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const prevCountRef = useRef(0);
  const loadingInFlightRef = useRef(false);

  const notify = (m: string, t: 'ok' | 'err' = 'ok') => {
    setToast({ m, t });
    setTimeout(() => setToast(null), 2000);
  };

  const loadMessages = useCallback(
    async (silent = false, targetLimit = limit) => {
      if (silent && loadingInFlightRef.current) return;
      loadingInFlightRef.current = true;
      if (!silent) setLoading(true);
      try {
        const now = Date.now();
        for (const [k, v] of Object.entries(pendingBodiesRef.current)) {
          if (v.until <= now) delete pendingBodiesRef.current[k];
        }
        const rawRows = await chatService.list(targetLimit, activeOrganizationId);
        const rows = rawRows.map((row) => {
          const pending = pendingBodiesRef.current[row.id];
          return pending && pending.until > now ? { ...row, body: pending.body } : row;
        });
        setMessages((prev) => {
          const same =
            prev.length === rows.length &&
            prev.every((item, idx) => item.id === rows[idx]?.id && item.body === rows[idx]?.body);
          return same ? prev : rows;
        });
      } catch (e) {
        if (!silent) notify(errorMessage(e), 'err');
      } finally {
        loadingInFlightRef.current = false;
        if (!silent) setLoading(false);
      }
    },
    [activeOrganizationId, limit]
  );

  useEffect(() => {
    void loadMessages(false, limit);
    let unsubscribe = () => {};
    try {
      unsubscribe = chatService.subscribe(() => void loadMessages(true, limit));
    } catch {}
    const interval = window.setInterval(() => {
      if (document.hidden) return;
      if (document.visibilityState === 'visible' && !loadingInFlightRef.current) void loadMessages(true, limit);
    }, 15000);
    return () => {
      unsubscribe();
      window.clearInterval(interval);
    };
  }, [limit, loadMessages]);

  useEffect(() => {
    if (messages.length > prevCountRef.current) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
    prevCountRef.current = messages.length;
  }, [messages.length]);

  const parsedList = useMemo(
    () =>
      messages
        .map((m) => ({ message: m, parsed: parseMessageBody(m.body) }))
        .filter(({ parsed }) => parsed.text.trim().length > 0),
    [messages]
  );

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
    return parsedList.filter(
      ({ message, parsed }) =>
        parsed.text.toLowerCase().includes(q) || message.sender_name.toLowerCase().includes(q)
    );
  }, [parsedList, searchQuery]);

  const handleLoadMore = async () => {
    if (loadingMore) return;
    setLoadingMore(true);
    const nextLimit = limit + 100;
    try {
      setLimit(nextLimit);
      await loadMessages(true, nextLimit);
    } finally {
      setLoadingMore(false);
    }
  };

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
    window.setTimeout(() => el.classList.remove('ring-2', 'ring-[#2aabee]/70', 'rounded-2xl'), 1100);
  }, []);

  const handleToggleReaction = useCallback(
    async (msg: ChatMessage, emoji: ReactionEmoji) => {
      const parsed = parseMessageBody(msg.body);
      const current = parsed.reactions[emoji] ?? 0;
      const nextBody = msg.body.includes(`[[react:`)
        ? msg.body.replace(
            /\r?\n\[\[react:[^\]]*\]\]$/,
            current > 0
              ? ''
              : `\n[[react:${emoji}:1]]`
          )
        : `${msg.body}\n[[react:${emoji}:1]]`;

      pendingBodiesRef.current[msg.id] = { body: nextBody, until: Date.now() + 8000 };
      setMessages((prev) => prev.map((m) => (m.id === msg.id ? { ...m, body: nextBody } : m)));

      try {
        const updated = await chatService.toggleReaction(msg, emoji);
        pendingBodiesRef.current[msg.id] = { body: updated.body, until: Date.now() + 5000 };
        setMessages((prev) => prev.map((m) => (m.id === msg.id ? updated : m)));
      } catch (err) {
        delete pendingBodiesRef.current[msg.id];
        notify(errorMessage(err), 'err');
        void loadMessages(true, limit);
      }
    },
    [limit, loadMessages]
  );

  const handleCopyText = useCallback(async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      notify('Nusxalandi');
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
      const meta: PinMeta = {
        id: msg.id,
        senderName: msg.sender_name,
        snippet: makeSnippet(currentText, 100),
      };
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
        notify('Yuqoriga qadab qo‘yildi');
        await loadMessages(true, limit);
      } catch (err) {
        notify(errorMessage(err), 'err');
      }
    },
    [activeOrganizationId, limit, loadMessages, user]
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
        notify('Tahrirlandi');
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
      if (editingId === id) {
        setEditingId(null);
        setText('');
      }
      if (activePin?.id === id) setPinnedOverride(null);
      notify("O'chirildi");
    } catch (err) {
      notify(errorMessage(err), 'err');
    }
  }

  const canDelete = (m: ChatMessage) => !!user && (m.sender_id === user.id || user.role === 'admin');

  return (
    <div className="flex h-[calc(100dvh-6.2rem)] min-h-[500px] flex-col lg:h-[calc(100vh-6.5rem)]">
      <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-[#eef2f7] shadow-xs">
        <div className="flex items-center justify-between gap-2 border-b border-slate-200/80 bg-white px-4 py-2.5 text-xs sm:text-sm text-slate-600">
          <div className="flex min-w-0 items-center gap-2">
            <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-emerald-500" />
            <span className="truncate font-bold text-slate-800">Umumiy chat</span>
            <span className="truncate text-slate-400">• {filteredList.length} ta</span>
          </div>
          <button
            type="button"
            onClick={() => setSearchOpen((prev) => {
              if (prev) setSearchQuery('');
              return !prev;
            })}
            className={cx(
              'rounded-full px-3 py-1 text-xs font-medium transition-colors',
              searchOpen ? 'bg-[#2aabee] text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            )}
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
              className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-1.5 text-sm text-slate-900 focus:border-[#2aabee] focus:bg-white focus:outline-none"
            />
          </div>
        )}

        {activePin && (
          <div className="flex items-center justify-between gap-2 border-b border-amber-200 bg-amber-50 px-3.5 py-2 text-xs">
            <button
              type="button"
              onClick={() => handleJumpToMessage(activePin.id)}
              className="min-w-0 flex-1 border-l-2 border-amber-500 pl-2.5 text-left"
            >
              <div className="font-semibold text-amber-900">Qadalgan • {activePin.senderName}</div>
              <div className="truncate text-amber-800">{activePin.snippet}</div>
            </button>
            <button
              type="button"
              onClick={() => setPinnedOverride(null)}
              className="rounded-lg px-2 py-1 text-xs text-amber-700 hover:bg-amber-200/60"
            >
              ✕
            </button>
          </div>
        )}

        <div
          ref={listRef}
          onScroll={handleScrollList}
          className="flex-1 space-y-3 overflow-y-auto px-3 py-3.5 sm:px-5"
        >
          {messages.length >= limit && !loading && (
            <div className="flex justify-center pb-1">
              <button
                type="button"
                onClick={() => void handleLoadMore()}
                disabled={loadingMore}
                className="rounded-full border border-slate-300 bg-white px-3.5 py-1 text-xs font-medium text-slate-700 shadow-2xs hover:bg-slate-50"
              >
                {loadingMore ? 'Yuklanmoqda...' : 'Yana yuklash (+100)'}
              </button>
            </div>
          )}

          {loading ? (
            <div className="py-12 text-center text-sm text-slate-500">Yuklanmoqda...</div>
          ) : filteredList.length === 0 ? (
            <div className="mx-auto my-10 max-w-xs rounded-2xl bg-white px-4 py-6 text-center text-sm text-slate-500 shadow-2xs">
              {searchQuery.trim() ? 'Mos xabar topilmadi.' : "Hali xabar yo'q."}
            </div>
          ) : (
            filteredList.map(({ message, parsed }) => (
              <Bubble
                key={message.id}
                message={message}
                mine={message.sender_id === user?.id}
                roleText={ROLE_LABEL[message.sender_role as Role] ?? message.sender_role}
                canDelete={canDelete(message)}
                replyTo={parsed.replyTo}
                pinMeta={parsed.pinMeta}
                edited={parsed.edited}
                reactions={parsed.reactions}
                text={parsed.text}
                onSelectReply={handleSelectReply}
                onJumpToMessage={handleJumpToMessage}
                onToggleReaction={(m, em) => void handleToggleReaction(m, em)}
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
          <button
            type="button"
            onClick={() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' })}
            aria-label="Pastga tushish"
            className="absolute bottom-20 right-4 z-10 flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 bg-white text-sm font-bold text-slate-700 shadow-md hover:bg-slate-50"
          >
            ↓
          </button>
        )}

        <div className="border-t border-slate-200 bg-white">
          {(replyTo || editingId) && (
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 bg-slate-50 px-3.5 py-2 text-xs">
              {editingId ? (
                <div className="min-w-0 flex-1 border-l-2 border-indigo-500 pl-2.5 text-left">
                  <div className="font-semibold text-indigo-700">Xabarni tahrirlash</div>
                  <div className="truncate text-slate-500">Matnni yangilab Saqlashni bosing</div>
                </div>
              ) : (
                replyTo && (
                  <button
                    type="button"
                    onClick={() => handleJumpToMessage(replyTo.id)}
                    className="min-w-0 flex-1 border-l-2 border-[#2aabee] pl-2.5 text-left"
                  >
                    <div className="font-semibold text-[#2aabee]">Javob: {replyTo.senderName}</div>
                    <div className="truncate text-slate-600">{replyTo.snippet}</div>
                  </button>
                )
              )}
              <button
                type="button"
                onClick={() => {
                  setReplyTo(null);
                  setEditingId(null);
                  setText('');
                }}
                className="rounded-lg px-2 py-1 text-xs text-slate-500 hover:bg-slate-200/70"
              >
                ✕
              </button>
            </div>
          )}

          <form onSubmit={handleSend} className="flex items-end gap-2 px-3 py-2.5 sm:px-4">
            <textarea
              ref={inputRef}
              rows={1}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={
                editingId ? 'Tahrirlangan matn...' : replyTo ? `${replyTo.senderName}ga javob...` : 'Xabar yozing...'
              }
              maxLength={2000}
              className="max-h-28 min-h-[42px] flex-1 resize-none rounded-2xl border border-slate-300 bg-slate-50 px-3.5 py-2 text-[15px] text-slate-900 placeholder:text-slate-400 focus:border-[#2aabee] focus:bg-white focus:outline-none"
            />
            <button
              type="submit"
              disabled={sending || !text.trim()}
              className={cx(
                'flex h-[42px] shrink-0 items-center justify-center rounded-2xl px-4 text-sm font-semibold text-white transition-colors',
                sending || !text.trim()
                  ? 'bg-slate-300 text-slate-500 cursor-not-allowed'
                  : 'bg-[#2aabee] hover:bg-[#2298d6]'
              )}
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
