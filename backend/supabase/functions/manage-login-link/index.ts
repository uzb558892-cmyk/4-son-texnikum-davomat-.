// Administrator ma'naviyatchi/navbatchi uchun DOIMIY kirish havolasini yaratadi, bekor qiladi yoki holatini ko'rsatadi.
// Havolaning o'zi bazada saqlanmaydi, faqat SHA-256 izi (token_hash).
import { corsHeaders, fail, isUuid, json, readJson, requireAdmin, serviceClient } from "./common.ts";

async function sha256Hex(s: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

function newToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return fail(405, "METHOD_NOT_ALLOWED", "Faqat POST");

  const svc = serviceClient();
  const auth = await requireAdmin(req, svc);
  if (auth instanceof Response) return auth;

  const body = await readJson(req);
  const action = body?.action;
  if (!body || !isUuid(body.user_id) || (action !== "create" && action !== "revoke" && action !== "status")) {
    return fail(422, "VALIDATION", "action yoki user_id noto‘g‘ri");
  }
  const userId = body.user_id as string;

  const { data: admin } = await svc.from("profiles").select("organization_id").eq("id", auth.userId).maybeSingle();
  const { data: target } = await svc
    .from("profiles").select("id, role, is_active, organization_id").eq("id", userId).maybeSingle();
  if (!target) return fail(404, "NOT_FOUND", "Foydalanuvchi topilmadi");
  if (!admin?.organization_id || target.organization_id !== admin.organization_id) {
    return fail(403, "FORBIDDEN", "Boshqa texnikum xodimi");
  }

  if (action === "status") {
    const { data: row } = await svc
      .from("login_links").select("created_at, revoked_at, last_used_at, use_count")
      .eq("user_id", userId).order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (!row) return json(200, { exists: false, active: false });
    return json(200, {
      exists: true, active: !row.revoked_at, created_at: row.created_at,
      last_used_at: row.last_used_at, use_count: row.use_count,
    });
  }

  if (action === "revoke") {
    const { error } = await svc.from("login_links")
      .update({ revoked_at: new Date().toISOString() }).eq("user_id", userId).is("revoked_at", null);
    if (error) return fail(500, "INTERNAL", "Bekor qilib bo‘lmadi");
    return json(200, { revoked: true });
  }

  // create
  if (!target.is_active) return fail(409, "INACTIVE", "Foydalanuvchi faol emas");
  if (target.role !== "manaviyatchi" && target.role !== "navbatchi") {
    return fail(403, "FORBIDDEN", "Havola faqat ma‘naviyatchi va navbatchi uchun");
  }
    const { error: revErr } = await svc.from("login_links").update({ revoked_at: new Date().toISOString() }).eq("user_id", userId).is("revoked_at", null);
    if (revErr) return fail(500, "INTERNAL", "Avvalgi havolani bekor qilib bo‘lmadi");
  const token = newToken();
  const { error: insErr } = await svc.from("login_links")
    .insert({ user_id: userId, token_hash: await sha256Hex(token), created_by: auth.userId });
  if (insErr) return fail(500, "INTERNAL", "Havola yaratilmadi");
  return json(200, { token });
});
