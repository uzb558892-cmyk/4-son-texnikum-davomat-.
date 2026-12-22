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

const REPLY_PREFIX_RE = /^\[\[reply:([^|\]]*)\|([^|\]]*)\|([^\]]*)\]\]\n?/;

function sanitizePart(value: string): string {
  return value.replace(/[|\]]/g, ' ').replace(/\s+/g, ' ').trim();
}

export function encodeReplyBody(body: string, replyTo?: ReplyMeta | null): string {
  const cleanBody = body.trim();
  if (!replyTo) return cleanBody;
  const safeId = sanitizePart(replyTo.id).slice(0, 64);
  const safeName = sanitizePart(replyTo.senderName).slice(0, 60) || 'Foydalanuvchi';
  const safeSnippet = sanitizePart(replyTo.snippet).slice(0, 120);
  return `[[reply:${safeId}|${safeName}|${safeSnippet}]]\n${cleanBody}`;
}

export function parseMessageBody(rawBody: string): { replyTo: ReplyMeta | null; text: string } {
  const match = REPLY_PREFIX_RE.exec(rawBody);
  if (!match) {
    return { replyTo: null, text: rawBody };
  }
  return {
    replyTo: {
      id: match[1] ?? '',
      senderName: match[2] || 'Foydalanuvchi',
      snippet: match[3] || '',
    },
    text: rawBody.slice(match[0].length),
  };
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
  }): Promise<ChatMessage> {
    const encodedBody = encodeReplyBody(input.body, input.replyTo);
    if (!encodedBody) throw new Error("Xabar matni bo'sh bo'lmasligi kerak.");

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
