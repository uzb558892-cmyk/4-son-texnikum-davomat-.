import { db } from './supabase';

export interface ChatMessage {
  id: string;
  organization_id: string | null;
  sender_id: string;
  sender_name: string;
  sender_role: string;
  body: string;
  created_at: string;
}

export interface ReplyMeta {
  id: string;
  senderName: string;
  snippet: string;
}

export interface PinMeta {
  id: string;
  senderName: string;
  snippet: string;
}

export type ReactionEmoji = '👍' | '✅' | '⚠️' | '❤️' | '🔥';
export const SUPPORTED_REACTIONS: ReactionEmoji[] = ['👍', '✅', '⚠️', '❤️', '🔥'];

const REPLY_LINE_RE = /^\[\[reply:([^|\]]*)\|([^|\]]*)\|([^\]]*)\]\]\r?\n?/;
const PIN_LINE_RE = /^\[\[pin:([^|\]]*)\|([^|\]]*)\|([^\]]*)\]\]\r?\n?/;
const REACT_LINE_RE = /\r?\n\[\[react:([^\]]*)\]\]$/;
const EDITED_SUFFIX = '\n[[edited]]';

function sanitizePart(value: string): string {
  return value.replace(/[|\]]/g, ' ').replace(/\s+/g, ' ').trim();
}

function emptyReactions(): Record<ReactionEmoji, number> {
  return { '👍': 0, '✅': 0, '⚠️': 0, '❤️': 0, '🔥': 0 };
}

function isReactionEmoji(val: string): val is ReactionEmoji {
  return SUPPORTED_REACTIONS.includes(val as ReactionEmoji);
}

export function makeSnippet(rawText: string, maxLen = 110): string {
  const withoutEdited = rawText.endsWith(EDITED_SUFFIX)
    ? rawText.slice(0, -EDITED_SUFFIX.length)
    : rawText;
  const cleaned = withoutEdited
    .replace(REACT_LINE_RE, '')
    .replace(/\[\[(?:reply|pin):[^\]]*\]\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.slice(0, maxLen) || 'Xabar';
}

export function encodeMessageBody(options: {
  body: string;
  replyTo?: ReplyMeta | null;
  pinMeta?: PinMeta | null;
  edited?: boolean;
  reactions?: Partial<Record<ReactionEmoji, number>>;
}): string {
  const cleanBody = options.body.trim();
  if (!cleanBody) throw new Error("Xabar matni bo'sh bo'lmasligi kerak.");

  const prefixes: string[] = [];

  if (options.replyTo) {
    const safeId = sanitizePart(options.replyTo.id).slice(0, 64);
    const safeName = sanitizePart(options.replyTo.senderName).slice(0, 60) || 'Foydalanuvchi';
    const safeSnippet = sanitizePart(options.replyTo.snippet).slice(0, 120);
    prefixes.push(`[[reply:${safeId}|${safeName}|${safeSnippet}]]`);
  }

  if (options.pinMeta) {
    const safeId = sanitizePart(options.pinMeta.id).slice(0, 64);
    const safeName = sanitizePart(options.pinMeta.senderName).slice(0, 60) || 'Foydalanuvchi';
    const safeSnippet = sanitizePart(options.pinMeta.snippet).slice(0, 120);
    prefixes.push(`[[pin:${safeId}|${safeName}|${safeSnippet}]]`);
  }

  const head = prefixes.length > 0 ? `${prefixes.join('\n')}\n` : '';
  const tailEdit = options.edited ? EDITED_SUFFIX : '';

  const reactEntries = SUPPORTED_REACTIONS
    .map((emoji) => [emoji, options.reactions?.[emoji] ?? 0] as const)
    .filter(([, count]) => count > 0)
    .map(([emoji, count]) => `${emoji}:${count}`);

  const tailReact = reactEntries.length > 0 ? `\n[[react:${reactEntries.join(',')}]]` : '';
  return `${head}${cleanBody}${tailEdit}${tailReact}`;
}

export function parseMessageBody(rawBody: string): {
  replyTo: ReplyMeta | null;
  pinMeta: PinMeta | null;
  edited: boolean;
  reactions: Record<ReactionEmoji, number>;
  text: string;
} {
  let rest = rawBody;
  let replyTo: ReplyMeta | null = null;
  let pinMeta: PinMeta | null = null;
  let edited = false;
  const reactions = emptyReactions();

  const reactMatch = REACT_LINE_RE.exec(rest);
  if (reactMatch) {
    rest = rest.slice(0, rest.length - reactMatch[0].length);
    const rawItems = (reactMatch[1] || '').split(',');
    for (const part of rawItems) {
      const [emoji, numStr] = part.split(':');
      const count = Number(numStr);
      if (emoji && isReactionEmoji(emoji) && Number.isFinite(count) && count > 0) {
        reactions[emoji] = Math.floor(count);
      }
    }
  }

  if (rest.endsWith(EDITED_SUFFIX)) {
    edited = true;
    rest = rest.slice(0, -EDITED_SUFFIX.length);
  }

  let matched = true;
  while (matched) {
    matched = false;
    const rMatch = REPLY_LINE_RE.exec(rest);
    if (rMatch) {
      replyTo = {
        id: rMatch[1] ?? '',
        senderName: rMatch[2] || 'Foydalanuvchi',
        snippet: rMatch[3] || '',
      };
      rest = rest.slice(rMatch[0].length);
      matched = true;
      continue;
    }

    const pMatch = PIN_LINE_RE.exec(rest);
    if (pMatch) {
      pinMeta = {
        id: pMatch[1] ?? '',
        senderName: pMatch[2] || 'Foydalanuvchi',
        snippet: pMatch[3] || '',
      };
      rest = rest.slice(pMatch[0].length);
      matched = true;
    }
  }

  return { replyTo, pinMeta, edited, reactions, text: rest };
}

export const chatService = {
  async list(limit = 100, organizationId?: string | null): Promise<ChatMessage[]> {
    let query = db()
      .from('chat_messages')
      .select('id, organization_id, sender_id, sender_name, sender_role, body, created_at')
      .order('created_at', { ascending: false })
      .limit(limit);

    if (organizationId) {
      query = query.or(`organization_id.eq.${organizationId},organization_id.is.null`);
    }

    const { data, error } = await query;
    if (error) throw error;
    return ((data ?? []) as ChatMessage[]).reverse();
  },

  async send(input: {
    body: string;
    senderId: string;
    senderName: string;
    senderRole: string;
    organizationId?: string | null;
    replyTo?: ReplyMeta | null;
    pinMeta?: PinMeta | null;
  }): Promise<ChatMessage> {
    const encodedBody = encodeMessageBody({
      body: input.body,
      replyTo: input.replyTo,
      pinMeta: input.pinMeta,
    });

    const { data, error } = await db()
      .from('chat_messages')
      .insert({
        body: encodedBody,
        sender_id: input.senderId,
        sender_name: input.senderName,
        sender_role: input.senderRole,
        organization_id: input.organizationId ?? null,
      })
      .select('id, organization_id, sender_id, sender_name, sender_role, body, created_at')
      .maybeSingle();

    if (error) throw error;
    if (data) return data as ChatMessage;

    return {
      id: `temp-${Date.now()}`,
      organization_id: input.organizationId ?? null,
      sender_id: input.senderId,
      sender_name: input.senderName,
      sender_role: input.senderRole,
      body: encodedBody,
      created_at: new Date().toISOString(),
    };
  },

  async updateBody(id: string, body: string): Promise<ChatMessage> {
    const encodedBody = encodeMessageBody({ body, edited: true });
    const { data, error } = await db()
      .from('chat_messages')
      .update({ body: encodedBody })
      .eq('id', id)
      .select('id, organization_id, sender_id, sender_name, sender_role, body, created_at')
      .maybeSingle();

    if (error) throw error;
    if (data) return data as ChatMessage;

    const { data: fallback, error: fbErr } = await db()
      .from('chat_messages')
      .select('id, organization_id, sender_id, sender_name, sender_role, body, created_at')
      .eq('id', id)
      .maybeSingle();

    if (fbErr) throw fbErr;
    if (!fallback) throw new Error("Xabar topilmadi yoki tahrirlashga ruxsat yo'q.");
    return fallback as ChatMessage;
  },

  async toggleReaction(msg: ChatMessage, emoji: ReactionEmoji): Promise<ChatMessage> {
    const parsed = parseMessageBody(msg.body);
    const current = parsed.reactions[emoji] ?? 0;
    const nextReactions: Record<ReactionEmoji, number> = {
      ...parsed.reactions,
      [emoji]: current > 0 ? 0 : 1,
    };

    const encodedBody = encodeMessageBody({
      body: parsed.text,
      replyTo: parsed.replyTo,
      pinMeta: parsed.pinMeta,
      edited: parsed.edited,
      reactions: nextReactions,
    });

    const { data, error } = await db()
      .from('chat_messages')
      .update({ body: encodedBody })
      .eq('id', msg.id)
      .select('id, organization_id, sender_id, sender_name, sender_role, body, created_at')
      .maybeSingle();

    if (error) throw error;
    if (data) return data as ChatMessage;

    return { ...msg, body: encodedBody };
  },

  async remove(id: string): Promise<void> {
    const { error } = await db().from('chat_messages').delete().eq('id', id);
    if (error) throw error;
  },

  subscribe(onChange: () => void): () => void {
      const client = db();
      let timer: ReturnType<typeof setTimeout> | undefined;
      const schedule = () => {
        if (timer !== undefined) clearTimeout(timer);
        timer = setTimeout(() => {
          timer = undefined;
          onChange();
        }, 150);
      };
      const channel = client
        .channel('public:chat_messages')
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'chat_messages' },
          schedule
        )
        .subscribe();

      return () => {
        if (timer !== undefined) clearTimeout(timer);
        void client.removeChannel(channel);
      };
    },
        () => onChange()
      )
      .subscribe();

    return () => {
      void client.removeChannel(channel);
    };
  },
};
