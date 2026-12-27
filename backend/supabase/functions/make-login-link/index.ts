// Administrator ma'naviyatchi yoki navbatchi uchun BIR MARTALIK kirish kodini yaratadi.
// Kod faqat o'sha xodimning o'z texnikumi uchun; admin hisoblariga yaratilmaydi.
import { corsHeaders, fail, isUuid, json, readJson, requireAdmin, serviceClient } from "./common.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return fail(405, "METHOD_NOT_ALLOWED", "Faqat POST");

  const svc = serviceClient();
  const auth = await requireAdmin(req, svc);
  if (auth instanceof Response) return auth;

  const body = await readJson(req);
  if (!body || !isUuid(body.user_id)) return fail(422, "VALIDATION", "user_id noto‘g‘ri");

  const { data: admin } = await svc.from("profiles").select("organization_id").eq("id", auth.userId).maybeSingle();
  const { data: target, error: tErr } = await svc
    .from("profiles").select("id, role, is_active, organization_id").eq("id", body.user_id).maybeSingle();
  if (tErr || !target) return fail(404, "NOT_FOUND", "Foydalanuvchi topilmadi");
  if (!target.is_active) return fail(409, "INACTIVE", "Foydalanuvchi faol emas");
  if (target.role !== "manaviyatchi" && target.role !== "navbatchi") {
    return fail(403, "FORBIDDEN", "Havola faqat ma‘naviyatchi va navbatchi uchun");
  }
  if (!admin?.organization_id || target.organization_id !== admin.organization_id) {
    return fail(403, "FORBIDDEN", "Boshqa texnikum xodimi");
  }

  const { data: u, error: uErr } = await svc.auth.admin.getUserById(target.id);
  if (uErr || !u.user?.email) return fail(404, "NOT_FOUND", "Pochta topilmadi");

  const { data: link, error: lErr } = await svc.auth.admin.generateLink({ type: "magiclink", email: u.user.email });
  const tokenHash = link?.properties?.hashed_token;
  if (lErr || !tokenHash) return fail(500, "INTERNAL", "Kod yaratilmadi");

  return json(200, { token_hash: tokenHash });
});
