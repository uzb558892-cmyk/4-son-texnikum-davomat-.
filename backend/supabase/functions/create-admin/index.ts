// Asosiy administrator (yoki ruxsat etilgan admin) 1-5-son texnikumlar uchun administrator yaratadi.
import { corsHeaders, fail, isEmail, isName, isStrongPassword, isUuid, json, readJson, requireAdmin, serviceClient } from "../_shared/common.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return fail(405, "METHOD_NOT_ALLOWED", "Faqat POST");

  const svc = serviceClient();
  const auth = await requireAdmin(req, svc);
  if (auth instanceof Response) return auth;

  const body = await readJson(req);
  if (!body) return fail(400, "BAD_REQUEST", "JSON tanasi kerak");
  const { email, password, full_name, phone, job_title, organization_id } = body;

  if (!isEmail(email)) return fail(422, "VALIDATION", "email noto‘g‘ri");
  if (!isStrongPassword(password)) return fail(422, "VALIDATION", "parol kamida 10 belgidan iborat bo‘lishi kerak");
  if (!isName(full_name)) return fail(422, "VALIDATION", "full_name noto‘g‘ri");
  if (phone != null && (typeof phone !== "string" || phone.length > 32)) return fail(422, "VALIDATION", "phone noto‘g‘ri");
  if (job_title != null && (typeof job_title !== "string" || job_title.length > 120)) return fail(422, "VALIDATION", "job_title noto‘g‘ri");

  let orgId: string | null = null;
  if (organization_id != null && organization_id !== "") {
    if (!isUuid(organization_id)) return fail(422, "VALIDATION", "organization_id noto‘g‘ri");
    orgId = organization_id as string;
  } else {
    const { data: defOrg } = await svc.from("organizations").select("id").eq("code", 4).maybeSingle();
    orgId = defOrg?.id ?? null;
  }

  const { data: created, error: createErr } = await svc.auth.admin.createUser({
    email, password, email_confirm: true, user_metadata: { full_name },
  });
  if (createErr || !created.user) return fail(400, "AUTH_CREATE_FAILED", createErr?.message ?? "Foydalanuvchi yaratilmadi");

  const { error: rpcErr } = await svc.rpc("create_second_admin_profile", {
    p_user_id: created.user.id,
    p_full_name: (full_name as string).trim(),
    p_phone: (phone as string | null | undefined) ?? null,
    p_job_title: (job_title as string | null | undefined) ?? null,
    p_organization_id: orgId,
  });
  if (rpcErr) {
    await svc.auth.admin.deleteUser(created.user.id);
    return fail(rpcErr.code === "P0001" ? 409 : 500, rpcErr.code === "P0001" ? "ADMIN_LIMIT" : "INTERNAL", rpcErr.message);
  }
  return json(201, {
    id: created.user.id,
    email,
    full_name: (full_name as string).trim(),
    phone: phone ?? null,
    job_title: job_title ?? null,
    organization_id: orgId,
    role: "admin",
  });
});
