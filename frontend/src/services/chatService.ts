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

const REPLY_LINE_RE = /^\[\[reply:([^|\]]*)\|([^|\]]*)\|([^\]]*)\]\]\r?\n?/;
const PIN_LINE_RE = /^\[\[pin:([^|\]]*)\|([^|\]]*)\|([^\]]*)\]\]\r?\n?/;
const EDITED_SUFFIX = '\n[[edited]]';

function sanitizePart(value: string): string {
  return value.replace(/[|\]]/g, ' ').replace(/\s+/g, ' ').trim();
}

export function makeSnippet(rawText: string, maxLen = 110): string {
  const withoutEdited = rawText.endsWith(EDITED_SUFFIX)
    ? rawText.slice(0, -EDITED_SUFFIX.length)
    : rawText;
  const cleaned = withoutEdited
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
  const tail = options.edited ? EDITED_SUFFIX : '';
  return `${head}${cleanBody}${tail}`;
}

export function parseMessageBody(rawBody: string): {
  replyTo: ReplyMeta | null;
  pinMeta: PinMeta | null;
  edited: boolean;
  text: string;
} {
  let rest = rawBody;
  let replyTo: ReplyMeta | null = null;
  let pinMeta: PinMeta | null = null;
  let edited = false;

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

  return { replyTo, pinMeta, edited, text: rest };
}

export const chatService = {
  async list(limit = 150, organizationId?: string | null): Promise<ChatMessage[]> {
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
      .single();

    if (error) throw error;
    return data as ChatMessage;
  },

  async updateBody(id: string, body: string): Promise<ChatMessage> {
    const encodedBody = encodeMessageBody({ body, edited: true });
    const { data, error } = await db()
      .from('chat_messages')
      .update({ body: encodedBody })
      .eq('id', id)
      .select('id, organization_id, sender_id, sender_name, sender_role, body, created_at')
      .single();

    if (error) throw error;
    return data as ChatMessage;
  },

  async remove(id: string): Promise<void> {
    const { error } = await db().from('chat_messages').delete().eq('id', id);
    if (error) throw error;
  },

  subscribe(onChange: () => void): () => void {
    const client = db();
    const channel = client
      .channel('public:chat_messages')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'chat_messages' },
        () => onChange()
      )
      .subscribe();

    return () => {
      void client.removeChannel(channel);
    };
  },
};
