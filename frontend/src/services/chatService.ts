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
  }): Promise<ChatMessage> {
    const trimmed = input.body.trim();
    if (!trimmed) throw new Error("Xabar matni bo'sh bo'lmasligi kerak.");

    const { data, error } = await db()
      .from('chat_messages')
      .insert({
        body: trimmed,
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
