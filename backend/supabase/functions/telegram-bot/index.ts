import { createClient, SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';

const BOT_TOKEN = Deno.env.get('TELEGRAM_BOT_TOKEN') ?? '';
const WEBHOOK_SECRET = Deno.env.get('TELEGRAM_WEBHOOK_SECRET') ?? '';
const OWNER_TELEGRAM_ID = Number(Deno.env.get('OWNER_TELEGRAM_ID') ?? '0');

const PAYMENT_CARD_NUMBER = Deno.env.get('PAYMENT_CARD_NUMBER') ?? '9860 3501 5506 8900';
const PAYMENT_CARD_HOLDER = Deno.env.get('PAYMENT_CARD_HOLDER') ?? '4-SON TEXNIKUM DAVOMAT';

const SUPABASE_URL_A = Deno.env.get('SUPABASE_URL_A') ?? Deno.env.get('SUPABASE_URL') ?? '';
const SUPABASE_SERVICE_ROLE_KEY_A =
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY_A') ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

const SUPABASE_URL_B = Deno.env.get('SUPABASE_URL_B') ?? '';
const SUPABASE_SERVICE_ROLE_KEY_B = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY_B') ?? '';

const RECEIPTS_BUCKET = 'payment-receipts';
const PAGE_SIZE = 8;

type DbKey = 'a' | 'b';
type PlanKey = 'monthly' | 'yearly';

interface TechnikumsConfig {
  key: string;
  label: string;
  db: DbKey;
  keywords: string[];
}

const TECHNIKUMS: TechnikumsConfig[] = [
  { key: '3-son', label: '3-son Texnikum', db: 'a', keywords: ['3-son', '3 son', '3-texnikum', '3'] },
  { key: '4-son', label: '4-son Texnikum', db: 'a', keywords: ['4-son', '4 son', '4-texnikum', '4'] },
  { key: '1-son', label: '1-son Texnikum', db: 'b', keywords: ['1-son', '1 son', '1-texnikum', '1'] },
  { key: '2-son', label: '2-son Texnikum', db: 'b', keywords: ['2-son', '2 son', '2-texnikum', '2'] }
];

interface BotState {
  step: 'choose_tech' | 'choose_user' | 'choose_plan' | 'awaiting_receipt';
  tech_key?: string;
  db_key?: DbKey;
  org_id?: string | null;
  org_name?: string;
  page?: number;
  search?: string;
  selected_user_id?: string;
  selected_user_name?: string;
  plan?: PlanKey;
  amount?: number;
  days?: number;
}

const memoryStates = new Map<number, BotState>();

function getDbClient(dbKey: DbKey): SupabaseClient | null {
  if (dbKey === 'a') {
    if (!SUPABASE_URL_A || !SUPABASE_SERVICE_ROLE_KEY_A) return null;
    return createClient(SUPABASE_URL_A, SUPABASE_SERVICE_ROLE_KEY_A);
  }
  if (!SUPABASE_URL_B || !SUPABASE_SERVICE_ROLE_KEY_B) return null;
  return createClient(SUPABASE_URL_B, SUPABASE_SERVICE_ROLE_KEY_B);
}

async function tg(method: string, payload: Record<string, unknown>) {
  if (!BOT_TOKEN) {
    console.error('Missing TELEGRAM_BOT_TOKEN');
    return null;
  }
  const res = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  return await res.json().catch(() => null);
}

async function sendText(chatId: number, text: string, replyMarkup?: unknown) {
  return await tg('sendMessage', {
    chat_id: chatId,
    text,
    parse_mode: 'HTML',
    ...(replyMarkup ? { reply_markup: replyMarkup } : {})
  });
}

async function editText(chatId: number, messageId: number, text: string, replyMarkup?: unknown) {
  return await tg('editMessageText', {
    chat_id: chatId,
    message_id: messageId,
    text,
    parse_mode: 'HTML',
    ...(replyMarkup ? { reply_markup: replyMarkup } : {})
  });
}

async function sendPhoto(
  chatId: number,
  photoBytes: Uint8Array,
  filename: string,
  caption: string,
  replyMarkup?: unknown
) {
  if (!BOT_TOKEN) return null;
  const form = new FormData();
  form.append('chat_id', String(chatId));
  form.append('caption', caption);
  form.append('parse_mode', 'HTML');
  if (replyMarkup) {
    form.append('reply_markup', JSON.stringify(replyMarkup));
  }
  const blob = new Blob([photoBytes], { type: 'image/jpeg' });
  form.append('photo', blob, filename);

  const res = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendPhoto`, {
    method: 'POST',
    body: form
  });
  return await res.json().catch(() => null);
}

async function loadState(chatId: number): Promise<BotState> {
  const db = getDbClient('a');
  if (db) {
    const { data, error } = await db.from('telegram_pay_sessions').select('state').eq('chat_id', chatId).maybeSingle();
    if (error) console.error('DIAG: holatni oqishda xato', error.message);
    else if (data?.state) return data.state as BotState;
  }
  return memoryStates.get(chatId) ?? { step: 'choose_tech', page: 0, search: '' };
}

async function saveState(chatId: number, state: BotState) {
  memoryStates.set(chatId, state);
  const db = getDbClient('a');
  if (!db) return;
  const { error } = await db.from('telegram_pay_sessions').upsert({ chat_id: chatId, state, updated_at: new Date().toISOString() });
  if (error) console.error('DIAG: holatni saqlashda xato', error.message);
}

async function showTechMenu(chatId: number, messageId?: number) {
  await saveState(chatId, { step: 'choose_tech', page: 0, search: '' });

  const keyboard = [
    [
      { text: '🏫 3-son Texnikum', callback_data: 'tech:3-son' },
      { text: '🏫 4-son Texnikum', callback_data: 'tech:4-son' }
    ],
    [
      { text: '🏫 1-son Texnikum', callback_data: 'tech:1-son' },
      { text: '🏫 2-son Texnikum', callback_data: 'tech:2-son' }
    ]
  ];

  const text =
    "💳 <b>4-son Texnikum Davomat — To'lov boti</b>\n\n" +
    "Premium obuna olish uchun avval <b>texnikumni tanlang</b>:";

  if (messageId) await editText(chatId, messageId, text, { inline_keyboard: keyboard });
  else await sendText(chatId, text, { inline_keyboard: keyboard });
}

async function resolveOrgId(db: SupabaseClient, techCfg: TechnikumsConfig): Promise<string | null> {
  try {
    const { data: orgs } = await db.from('organizations').select('id, name');
    if (!orgs?.length) return null;
    for (const org of orgs) {
      const nameLower = String(org.name ?? '').toLowerCase();
      if (techCfg.keywords.some((kw) => nameLower.includes(kw.toLowerCase()))) {
        return String(org.id);
      }
    }
    return orgs.length === 1 ? String(orgs[0].id) : null;
  } catch {
    return null;
  }
}

async function fetchTexnikumUsers(
  db: SupabaseClient,
  orgId: string | null,
  search: string
): Promise<Array<{ id: string; full_name: string; role?: string | null }>> {
  let query = db.from('profiles').select('*').order('full_name', { ascending: true });
  if (orgId) {
    if (!orgId) { throw new Error("organization_id aniqlanmadi"); }
    query = query.eq('organization_id', orgId);
  }
  const { data, error } = await query;
  if (error || !data) return [];

  const q = search.trim().toLowerCase();
  return data
    .filter((row: Record<string, unknown>) => {
      if (row.is_active === false) return false;
      const name = String(row.full_name ?? '').trim();
      if (!name) return false;
      if (!q) return true;
      return name.toLowerCase().includes(q);
    })
    .map((row: Record<string, unknown>) => ({
      id: String(row.id),
      full_name: String(row.full_name),
      role: row.role ? String(row.role) : null
    }));
}

async function showUsersMenu(chatId: number, state: BotState, messageId?: number) {
  const dbKey = state.db_key ?? 'a';
  const db = getDbClient(dbKey);
  if (!db) {
    await sendText(chatId, "❌ Bazaga ulanish sozlanmagan (Secrets ni tekshiring).");
    return;
  }

  const users = await fetchTexnikumUsers(db, state.org_id ?? null, state.search ?? '');
  const totalPages = Math.max(1, Math.ceil(users.length / PAGE_SIZE));
  const page = Math.min(Math.max(0, state.page ?? 0), totalPages - 1);

  const nextState: BotState = { ...state, step: 'choose_user', page };
  await saveState(chatId, nextState);

  const slice = users.slice(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE);
  const rows: Array<Array<{ text: string; callback_data: string }>> = [];

  for (const u of slice) {
    const label = u.role ? `${u.full_name} (${u.role})` : u.full_name;
    rows.push([{ text: `👤 ${label.slice(0, 58)}`, callback_data: `usr:${u.id}` }]);
  }

  const navRow: Array<{ text: string; callback_data: string }> = [];
  if (page > 0) navRow.push({ text: '⬅️ Oldingi', callback_data: `pg:${page - 1}` });
  if (page < totalPages - 1) navRow.push({ text: 'Keyingi ➡️', callback_data: `pg:${page + 1}` });
  if (navRow.length) rows.push(navRow);

  rows.push([{ text: '🏫 Texnikumni almashtirish', callback_data: 'back_tech' }]);

  const searchInfo = state.search ? `\n🔎 Qidiruv: <code>${state.search}</code>` : '';
  const text =
    `🏫 <b>${state.org_name ?? state.tech_key}</b>${searchInfo}\n` +
    `O'zingizni ro'yxatdan tanlang (Sahifa <b>${page + 1}/${totalPages}</b>, jami <b>${users.length}</b> ta):\n\n` +
    `<i>Ism yoki familiya yozib qidirishingiz mumkin.</i>`;

  if (messageId) await editText(chatId, messageId, text, { inline_keyboard: rows });
  else await sendText(chatId, text, { inline_keyboard: rows });
}

async function showPlanMenu(chatId: number, state: BotState, messageId?: number) {
  await saveState(chatId, { ...state, step: 'choose_plan' });

  const keyboard = [
    [{ text: "📅 Oylik — 10 000 so'm (30 kun)", callback_data: 'plan:monthly' }],
    [{ text: "🗓 Yillik — 80 000 so'm (365 kun)", callback_data: 'plan:yearly' }],
    [{ text: "⬅️ Ro'yxatga qaytish", callback_data: 'back_users' }]
  ];

  const text =
    `👤 Foydalanuvchi: <b>${state.selected_user_name}</b>\n` +
    `🏫 Texnikum: <b>${state.org_name ?? state.tech_key}</b>\n\n` +
    `<b>Tarifni tanlang:</b>`;

  if (messageId) await editText(chatId, messageId, text, { inline_keyboard: keyboard });
  else await sendText(chatId, text, { inline_keyboard: keyboard });
}

async function showPaymentInstructions(chatId: number, state: BotState, messageId?: number) {
  const plan = state.plan ?? 'monthly';
  const amount = plan === 'yearly' ? 80000 : 10000;
  const days = plan === 'yearly' ? 365 : 30;
  const planLabel = plan === 'yearly' ? 'Yillik (365 kun)' : 'Oylik (30 kun)';

  await saveState(chatId, { ...state, step: 'awaiting_receipt', amount, days });

  const keyboard = [
    [{ text: '⬅️ Tarifni o‘zgartirish', callback_data: 'back_plan' }],
    [{ text: '🏠 Boshiga qaytish', callback_data: 'back_tech' }]
  ];

  const text =
    `💳 <b>To'lov ma'lumotlari</b>\n\n` +
    `👤 Foydalanuvchi: <b>${state.selected_user_name}</b>\n` +
    `🏫 Texnikum: <b>${state.org_name ?? state.tech_key}</b>\n` +
    `📦 Tarif: <b>${planLabel}</b>\n` +
    `💰 Summa: <b>${amount.toLocaleString('ru-RU')} so'm</b>\n` +
    `💳 Karta: <code>${PAYMENT_CARD_NUMBER}</code>\n` +
    `👨‍💼 Karta egasi: <b>${PAYMENT_CARD_HOLDER}</b>\n\n` +
    `📸 To'lov qilgach, <b>chek skrinshotini rasm qilib</b> shu chatga yuboring.`;

  if (messageId) await editText(chatId, messageId, text, { inline_keyboard: keyboard });
  else await sendText(chatId, text, { inline_keyboard: keyboard });
}

async function downloadTelegramFile(fileId: string): Promise<Uint8Array | null> {
  const info = await tg('getFile', { file_id: fileId });
  const filePath = info?.result?.file_path;
  if (!filePath || !BOT_TOKEN) return null;

  const res = await fetch(`https://api.telegram.org/file/bot${BOT_TOKEN}/${filePath}`);
  if (!res.ok) return null;
  const buf = await res.arrayBuffer();
  return new Uint8Array(buf);
}

async function handleReceiptPhoto(chatId: number, fileId: string) {
  const state = await loadState(chatId);
  if (state.step !== 'awaiting_receipt' || !state.selected_user_id || !state.plan) {
    await sendText(
      chatId,
      "Avval /start orqali texnikum, foydalanuvchi va tarifni tanlang."
    );
    return;
  }

  const dbKey = state.db_key ?? 'a';
  const db = getDbClient(dbKey);
  if (!db) {
    await sendText(chatId, "❌ Bazaga ulanishda xatolik.");
    return;
  }

  const photoBytes = await downloadTelegramFile(fileId);
  if (!photoBytes) {
    await sendText(chatId, "❌ Rasmni yuklab olishda xatolik. Qayta yuboring.");
    return;
  }

  const amount = state.plan === 'yearly' ? 80000 : 10000;
  const storagePath = `${dbKey}/${state.selected_user_id}/${Date.now()}_${chatId}.jpg`;

  const { error: uploadErr } = await db.storage
    .from(RECEIPTS_BUCKET)
    .upload(storagePath, photoBytes, {
      contentType: 'image/jpeg',
      upsert: false
    });

  if (uploadErr) {
    console.error('Bucket upload error:', uploadErr);
    await sendText(
      chatId,
      "❌ Chek rasmini saqlashda xatolik yuz berdi. Keyinroq qayta urinib ko'ring."
    );
    return;
  }

  const insertPayload: Record<string, unknown> = {
    user_id: state.selected_user_id,
    plan: state.plan,
    amount,
    receipt_url: storagePath,
    status: 'pending'
  };
  if (state.org_id) {
    insertPayload.organization_id = state.org_id;
  }

  let createdReq: { id: string } | null = null;
  const { data: reqData, error: reqErr } = await db
    .from('payment_requests')
    .insert(insertPayload)
    .select('id')
    .single();

  if (reqErr) {
    delete insertPayload.organization_id;
    const retry = await db
      .from('payment_requests')
      .insert(insertPayload)
      .select('id')
      .single();
    if (retry.error || !retry.data) {
      console.error('payment_requests insert error:', retry.error);
      await sendText(chatId, "❌ To'lov so'rovini ro'yxatga olishda xatolik.");
      return;
    }
    createdReq = retry.data as { id: string };
  } else {
    createdReq = reqData as { id: string };
  }

  await sendText(
    chatId,
    "✅ <b>Chek qabul qilindi!</b>\n" +
      "So'rovingiz administratorga yuborildi. Tasdiqlangach sizga xabar beriladi."
  );

  if (OWNER_TELEGRAM_ID > 0) {
    const planText = state.plan === 'yearly' ? 'Yillik (365 kun)' : 'Oylik (30 kun)';
    const caption =
      `🔔 <b>Yangi to'lov so'rovi (#${createdReq.id.slice(0, 8)})</b>\n` +
      `🏫 Texnikum: <b>${state.org_name ?? state.tech_key}</b> (Baza: <code>${dbKey}</code>)\n` +
      `👤 Foydalanuvchi: <b>${state.selected_user_name}</b>\n` +
      `📦 Tarif: <b>${planText}</b>\n` +
      `💰 Summa: <b>${amount.toLocaleString('ru-RU')} so'm</b>\n` +
      `💬 Sender chat_id: <code>${chatId}</code>`;

    const ownerMarkup = {
      inline_keyboard: [
        [
          {
            text: '✅ Tasdiqlash',
            callback_data: `appr:${dbKey}:${createdReq.id}:${chatId}`
          },
          {
            text: '❌ Rad etish',
            callback_data: `rej:${dbKey}:${createdReq.id}:${chatId}`
          }
        ]
      ]
    };

    await sendPhoto(
      OWNER_TELEGRAM_ID,
      photoBytes,
      `receipt_${createdReq.id}.jpg`,
      caption,
      ownerMarkup
    );
  }

  await saveState(chatId, { step: 'choose_tech', page: 0, search: '' });
}

async function approvePaymentInDb(
  dbKey: DbKey,
  requestId: string
): Promise<{ ok: boolean; message: string; expiresAt?: string; plan?: PlanKey }> {
  const db = getDbClient(dbKey);
  if (!db) return { ok: false, message: "Bazaga ulanish yo'q." };

  const { data: reqRow, error: fetchErr } = await db
    .from('payment_requests')
    .select('*')
    .eq('id', requestId)
    .maybeSingle();

  if (fetchErr || !reqRow) {
    return { ok: false, message: "To'lov so'rovi topilmadi." };
  }

  if (reqRow.status !== 'pending') {
    return { ok: false, message: `Bu so'rov allaqachon ko'rib chiqilgan (${reqRow.status}).` };
  }

  const plan: PlanKey = reqRow.plan === 'yearly' ? 'yearly' : 'monthly';
  const daysToAdd = plan === 'yearly' ? 365 : 30;
  const userId = String(reqRow.user_id);

  const { data: existingSub } = await db
    .from('subscriptions')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle();

  const nowMs = Date.now();
  let baseMs = nowMs;
  if (existingSub?.expires_at) {
    const expMs = new Date(String(existingSub.expires_at)).getTime();
    if (!Number.isNaN(expMs) && expMs > nowMs) {
      baseMs = expMs;
    }
  }

  const newExpiresIso = new Date(baseMs + daysToAdd * 24 * 60 * 60 * 1000).toISOString();

  const { error: updReqErr } = await db
    .from('payment_requests')
    .update({ status: 'approved' })
    .eq('id', requestId)
    .eq('status', 'pending');

  if (updReqErr) {
    return { ok: false, message: "So'rov holatini yangilashda xatolik." };
  }

  if (existingSub) {
    const { error: subErr } = await db
      .from('subscriptions')
      .update({
        plan,
        status: 'active',
        expires_at: newExpiresIso
      })
      .eq('user_id', userId);
    if (subErr) {
      return { ok: false, message: `Obunani yangilashda xatolik: ${subErr.message}` };
    }
  } else {
    const { error: insSubErr } = await db.from('subscriptions').insert({
      user_id: userId,
      plan,
      status: 'active',
      expires_at: newExpiresIso
    });
    if (insSubErr) {
      return { ok: false, message: `Obuna yaratishda xatolik: ${insSubErr.message}` };
    }
  }

  return {
    ok: true,
    message: `Tasdiqlandi (+${daysToAdd} kun). Yangi muddat: ${newExpiresIso.slice(0, 10)}`,
    expiresAt: newExpiresIso,
    plan
  };
}

async function rejectPaymentInDb(
  dbKey: DbKey,
  requestId: string
): Promise<{ ok: boolean; message: string }> {
  const db = getDbClient(dbKey);
  if (!db) return { ok: false, message: "Bazaga ulanish yo'q." };

  const { data: reqRow } = await db
    .from('payment_requests')
    .select('id, status')
    .eq('id', requestId)
    .maybeSingle();

  if (!reqRow) return { ok: false, message: "To'lov so'rovi topilmadi." };
  if (reqRow.status !== 'pending') {
    return { ok: false, message: `Allaqachon ko'rib chiqilgan (${reqRow.status}).` };
  }

  const { error } = await db
    .from('payment_requests')
    .update({ status: 'rejected' })
    .eq('id', requestId)
    .eq('status', 'pending');

  if (error) return { ok: false, message: error.message };
  return { ok: true, message: "So'rov rad etildi." };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { status: 200 });
  }
  if (req.method !== 'POST') {
    return new Response('Method Not Allowed', { status: 405 });
  }

  if (WEBHOOK_SECRET) {
    const sig = req.headers.get('x-telegram-bot-api-secret-token') ?? '';
    if (sig !== WEBHOOK_SECRET) {
      return new Response('Forbidden', { status: 403 });
    }
  }

  try {
    const update = await req.json();

    if (update.message) {
      const msg = update.message;
      const chatId = Number(msg.chat?.id);
      if (!chatId) return new Response('OK', { status: 200 });

      if (Array.isArray(msg.photo) && msg.photo.length > 0) {
        const largest = msg.photo[msg.photo.length - 1];
        await handleReceiptPhoto(chatId, String(largest.file_id));
        return new Response('OK', { status: 200 });
      }

      if (typeof msg.text === 'string') {
        const text = msg.text.trim();
        if (text === '/start' || text === '/help' || text === '/cancel') {
          await showTechMenu(chatId);
          return new Response('OK', { status: 200 });
        }

        const state = await loadState(chatId);
        if (state.step === 'choose_user') {
          await saveState(chatId, { ...state, search: text, page: 0 });
          await showUsersMenu(chatId, { ...state, search: text, page: 0 });
          return new Response('OK', { status: 200 });
        }

        if (state.step === 'awaiting_receipt') {
          await sendText(
            chatId,
            "📸 Iltimos, to'lov chekini <b>rasm (skrinshot)</b> ko'rinishida yuboring."
          );
          return new Response('OK', { status: 200 });
        }

        await showTechMenu(chatId);
        return new Response('OK', { status: 200 });
      }
    }

    if (update.callback_query) {
      const cq = update.callback_query;
      const actorId = Number(cq.from?.id ?? 0);
      const chatId = Number(cq.message?.chat?.id ?? 0);
      const messageId = Number(cq.message?.message_id ?? 0);
      const data = String(cq.data ?? '');

      if (data.startsWith('appr:') || data.startsWith('rej:')) {
        if (!OWNER_TELEGRAM_ID || actorId !== OWNER_TELEGRAM_ID) {
          await tg('answerCallbackQuery', {
            callback_query_id: cq.id,
            text: "Faqat bot egasi tasdiqlashi yoki rad etishi mumkin!",
            show_alert: true
          });
          return new Response('OK', { status: 200 });
        }

        const parts = data.split(':');
        const action = parts[0];
        const dbKey: DbKey = parts[1] === 'b' ? 'b' : 'a';
        const requestId = parts[2] ?? '';
        const senderChatId = Number(parts[3] ?? '0');

        if (action === 'appr') {
          const res = await approvePaymentInDb(dbKey, requestId);
          await tg('answerCallbackQuery', {
            callback_query_id: cq.id,
            text: res.message,
            show_alert: true
          });

          if (res.ok) {
            const newCaption =
              `${String(cq.message?.caption ?? '')}\n\n✅ <b>TASDIQLANDI</b> (${res.expiresAt?.slice(0, 10) ?? ''})`;
            await tg('editMessageCaption', {
              chat_id: chatId,
              message_id: messageId,
              caption: newCaption,
              parse_mode: 'HTML'
            });

            if (senderChatId > 0) {
              const planName = res.plan === 'yearly' ? 'Yillik (365 kun)' : 'Oylik (30 kun)';
              await sendText(
                senderChatId,
                `🎉 <b>To'lovingiz tasdiqlandi!</b>\n` +
                  `📦 Tarif: <b>${planName}</b>\n` +
                  `📅 Obuna amal qilish muddati: <b>${res.expiresAt?.slice(0, 10) ?? ''}</b>`
              );
            }
          }
        } else {
          const res = await rejectPaymentInDb(dbKey, requestId);
          await tg('answerCallbackQuery', {
            callback_query_id: cq.id,
            text: res.message,
            show_alert: true
          });

          if (res.ok) {
            const newCaption = `${String(cq.message?.caption ?? '')}\n\n❌ <b>RAD ETILDI</b>`;
            await tg('editMessageCaption', {
              chat_id: chatId,
              message_id: messageId,
              caption: newCaption,
              parse_mode: 'HTML'
            });

            if (senderChatId > 0) {
              await sendText(
                senderChatId,
                "❌ <b>To'lov cheki tasdiqlanmadi (rad etildi).</b>\n" +
                  "Qayta tekshirib, /start orqali yangidan yuborishingiz mumkin."
              );
            }
          }
        }
        return new Response('OK', { status: 200 });
      }

      const state = await loadState(chatId);

      if (data === 'back_tech') {
        await tg('answerCallbackQuery', { callback_query_id: cq.id });
        await showTechMenu(chatId, messageId);
        return new Response('OK', { status: 200 });
      }

      if (data.startsWith('tech:')) {
        const techKey = data.slice(5);
        const cfg = TECHNIKUMS.find((t) => t.key === techKey) ?? TECHNIKUMS[0];
        const db = getDbClient(cfg.db);
        const orgId = db ? await resolveOrgId(db, cfg) : null;

        const nextState: BotState = {
          step: 'choose_user',
          tech_key: cfg.key,
          org_name: cfg.label,
          db_key: cfg.db,
          org_id: orgId,
          page: 0,
          search: ''
        };
        await tg('answerCallbackQuery', { callback_query_id: cq.id });
        await showUsersMenu(chatId, nextState, messageId);
        return new Response('OK', { status: 200 });
      }

      if (data.startsWith('pg:')) {
        const nextPage = Number(data.slice(3)) || 0;
        const nextState: BotState = { ...state, page: nextPage };
        await tg('answerCallbackQuery', { callback_query_id: cq.id });
        await showUsersMenu(chatId, nextState, messageId);
        return new Response('OK', { status: 200 });
      }

      if (data === 'back_users') {
        await tg('answerCallbackQuery', { callback_query_id: cq.id });
        await showUsersMenu(chatId, { ...state, step: 'choose_user' }, messageId);
        return new Response('OK', { status: 200 });
      }

      if (data.startsWith('usr:')) {
        const userId = data.slice(4);
        const db = getDbClient(state.db_key ?? 'a');
        let userName = 'Foydalanuvchi';
        if (db) {
          const { data: prof } = await db
            .from('profiles')
            .select('full_name')
            .eq('id', userId)
            .maybeSingle();
          if (prof?.full_name) userName = String(prof.full_name);
        }
        const nextState: BotState = {
          ...state,
          step: 'choose_plan',
          selected_user_id: userId,
          selected_user_name: userName
        };
        await tg('answerCallbackQuery', { callback_query_id: cq.id });
        await showPlanMenu(chatId, nextState, messageId);
        return new Response('OK', { status: 200 });
      }

      if (data === 'back_plan') {
        await tg('answerCallbackQuery', { callback_query_id: cq.id });
        await showPlanMenu(chatId, state, messageId);
        return new Response('OK', { status: 200 });
      }

      if (data.startsWith('plan:')) {
        const plan: PlanKey = data.slice(5) === 'yearly' ? 'yearly' : 'monthly';
        const amount = plan === 'yearly' ? 80000 : 10000;
        const days = plan === 'yearly' ? 365 : 30;
        const nextState: BotState = {
          ...state,
          step: 'awaiting_receipt',
          plan,
          amount,
          days
        };
        await tg('answerCallbackQuery', { callback_query_id: cq.id });
        await showPaymentInstructions(chatId, nextState, messageId);
        return new Response('OK', { status: 200 });
      }

      await tg('answerCallbackQuery', { callback_query_id: cq.id });
    }

    return new Response('OK', { status: 200 });
  } catch (err) {
    console.error('Payment bot error:', err);
    return new Response('OK', { status: 200 });
  }
});
