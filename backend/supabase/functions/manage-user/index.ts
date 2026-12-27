import {
  corsHeaders,
  fail,
  isName,
  isStrongPassword,
  isUuid,
  json,
  readJson,
  rejectIfReadOnlyAdmin,
  requireAdmin,
  serviceClient,
} from "../_shared/common.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return fail(405, "METHOD_NOT_ALLOWED", "Faqat POST so‘rov qabul qilinadi");

  const body = await readJson(req);
  if (!body) return fail(400, "INVALID_JSON", "Noto‘g‘ri JSON");

  let svc;
  try {
    svc = serviceClient();
  } catch (e) {
    console.error("serviceClient error:", e);
    return fail(500, "CONFIG_ERROR", "Server konfiguratsiyasi xatosi");
  }

  const auth = await requireAdmin(req, svc);
  if (auth instanceof Response) return auth;

  const roBlock = rejectIfReadOnlyAdmin(auth);
  if (roBlock) return roBlock;

  if (!auth.organizationId) {
    return fail(403, "MISSING_ORG", "Administratorga tashkilot biriktirilmagan");
  }

  const action = String(body.action ?? "");
  const userId = String(body.userId ?? "");
  if (!isUuid(userId)) return fail(400, "INVALID_USER_ID", "Noto‘g‘ri userId");

  const { data: targetProfile, error: targetErr } = await svc
    .from("profiles")
    .select("id, full_name, role, is_primary, group_id, is_active, organization_id")
    .eq("id", userId)
    .maybeSingle();

  if (targetErr) {
    console.error("manage-user target lookup error:", targetErr);
    return fail(500, "DB_ERROR", "Foydalanuvchi profilini tekshirib bo‘lmadi");
  }
  if (!targetProfile) {
    return fail(404, "NOT_FOUND", "Foydalanuvchi topilmadi");
  }
  if (targetProfile.organization_id !== auth.organizationId) {
    return fail(403, "ORG_MISMATCH", "Boshqa tashkilot foydalanuvchisini boshqarish mumkin emas");
  }
    if ((targetProfile as { is_primary?: boolean | null }).is_primary) {
      return fail(403, "PRIMARY_ADMIN_PROTECTED", "Asosiy administratorni boshqarish mumkin emas");
    }

  try {
    if (action === "update_profile") {
      const updates: Record<string, unknown> = {};
      if (body.full_name !== undefined) {
        if (!isName(body.full_name)) return fail(400, "INVALID_NAME", "Ism 2..120 belgi bo‘lishi kerak");
        updates.full_name = String(body.full_name).trim();
      }
      if (body.role !== undefined) {
        const role = String(body.role);
        if (!["admin", "manaviyatchi", "davomatchi", "navbatchi", "group_leader"].includes(role)) {
          return fail(400, "INVALID_ROLE", "Noto‘g‘ri rol");
        }
        updates.role = role;
      }
      if (body.group_id !== undefined) {
        if (body.group_id === null || body.group_id === "") {
          updates.group_id = null;
        } else {
          if (!isUuid(body.group_id)) return fail(400, "INVALID_GROUP_ID", "Noto‘g‘ri group_id");
          const { data: grp, error: grpErr } = await svc
            .from("groups")
            .select("id, organization_id")
            .eq("id", body.group_id)
            .maybeSingle();
          if (grpErr || !grp) return fail(404, "GROUP_NOT_FOUND", "Guruh topilmadi");
          if (grp.organization_id !== auth.organizationId) {
            return fail(403, "ORG_MISMATCH", "Boshqa tashkilot guruhini biriktirib bo‘lmaydi");
          }
          updates.group_id = grp.id;
        }
      }
      if (body.is_active !== undefined) {
        if (typeof body.is_active !== "boolean") return fail(400, "INVALID_ACTIVE", "is_active boolean bo‘lishi kerak");
        if (userId === auth.userId && body.is_active === false) {
          return fail(400, "SELF_DEACTIVATE", "O‘z hisobingizni o‘chira olmaysiz");
        }
        updates.is_active = body.is_active;
      }

      if (Object.keys(updates).length === 0) {
        return fail(400, "EMPTY_UPDATE", "Yangilash uchun maydon berilmagan");
      }

      const { error: updErr } = await svc
        .from("profiles")
        .update(updates)
        .eq("id", userId)
        .eq("organization_id", auth.organizationId);
      if (updErr) {
        console.error("manage-user update_profile error:", updErr);
        return fail(500, "DB_ERROR", "Profilni yangilab bo‘lmadi");
      }

      if (typeof updates.is_active === "boolean") {
          const banDuration = updates.is_active ? "none" : "876000h";
          const { error: banErr } = await svc.auth.admin.updateUserById(userId, { ban_duration: banDuration });
          if (banErr) {
            console.error("manage-user ban_duration sync error:", banErr);
            const prevState: Record<string, unknown> = {};
            for (const k of Object.keys(updates)) {
              prevState[k] = (targetProfile as Record<string, unknown>)[k];
            }
            await svc.from("profiles").update(prevState).eq("id", userId).eq("organization_id", auth.organizationId).catch(() => {});
            return fail(500, "AUTH_ERROR", "Foydalanuvchi faollik holatini Auth bilan sinxronlab bo‘lmadi");
          }
        }
        return json(200, { ok: true, userId });
    }

    if (action === "reset_password") {
      const password = typeof body.password === "string" ? body.password : "";
      if (!isStrongPassword(password)) {
        return fail(400, "WEAK_PASSWORD", "Parol kamida 10 ta belgidan iborat bo‘lishi kerak");
      }
      const { error: pwErr } = await svc.auth.admin.updateUserById(userId, { password });
      if (pwErr) {
        console.error("manage-user reset_password error:", pwErr);
        return fail(500, "AUTH_ERROR", "Parolni yangilab bo‘lmadi");
      }
      return json(200, { ok: true, userId });
    }

    if (action === "delete_user") {
      if (userId === auth.userId) {
        return fail(400, "SELF_DELETE", "O‘z hisobingizni o‘chira olmaysiz");
      }
      const { error: delErr } = await svc.auth.admin.deleteUser(userId);
      if (delErr) {
        console.error("manage-user delete_user error:", delErr);
        return fail(500, "AUTH_ERROR", "Foydalanuvchini o‘chirib bo‘lmadi");
      }
      return json(200, { ok: true, userId });
    }

    return fail(400, "UNKNOWN_ACTION", "Noma’lum amal");
  } catch (e) {
    console.error("manage-user unexpected error:", e);
    return fail(500, "INTERNAL", "Kutilmagan xatolik yuz berdi");
  }
});
