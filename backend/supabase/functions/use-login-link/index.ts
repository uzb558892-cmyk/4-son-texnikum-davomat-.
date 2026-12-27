// Doimiy kirish havolasi ochilganda ishlaydi: havolani tekshiradi va qisqa muddatli kirish kodini beradi.
// Hammaga ochiq (JWT talab qilinmaydi), lekin faqat bekor qilinmagan havola bilan ishlaydi.
import { corsHeaders, fail, json, readJson, serviceClient } from "./common.ts";

async function sha256Hex(s: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

const INVALID = "Havola yaroqsiz yoki bekor qilingan";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return fail(405, "METHOD_NOT_ALLOWED", "Faqat POST");

  const body = await readJson(req);
  const token = body?.token;
  if (typeof token !== "string" || token.length < 20 || token.length > 200) return fail(401, "INVALID", INVALID);

  const svc = serviceClient();
  const { data: link } = await svc
    .from("login_links").select("id, user_id, revoked_at, use_count")
    .eq("token_hash", await sha256Hex(token)).maybeSingle();
  if (!link || link.revoked_at) return fail(401, "INVALID", INVALID);

  const { data: profile } = await svc
    .from("profiles").select("role, is_active, organization_id").eq("id", link.user_id).maybeSingle();
  if (!profile || !profile.is_active || !profile.organization_id || (profile.role !== "manaviyatchi" && profile.role !== "navbatchi")) {
    return fail(401, "INVALID", INVALID);
  }

  const { data: u } = await svc.auth.admin.getUserById(link.user_id);
  const email = u?.user?.email;
  if (!email) return fail(401, "INVALID", INVALID);

  const { data: gen, error: genErr } = await svc.auth.admin.generateLink({ type: "magiclink", email });
  const tokenHash = gen?.properties?.hashed_token;
  if (genErr || !tokenHash) return fail(500, "INTERNAL", "Kirish kodi yaratilmadi");

  await svc.from("login_links")
    .update({ last_used_at: new Date().toISOString(), use_count: (link.use_count ?? 0) + 1 }).eq("id", link.id).eq("use_count", link.use_count ?? 0);

  return json(200, { token_hash: tokenHash });
});
