import {
  corsHeaders,
  fail,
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

  const groupId = String(body.groupId ?? "");
  if (!isUuid(groupId)) return fail(400, "INVALID_GROUP_ID", "Noto‘g‘ri groupId");

  const leaderIdRaw = body.leaderId;
  const leaderId = leaderIdRaw === null || leaderIdRaw === "" || leaderIdRaw === undefined ? null : String(leaderIdRaw);
  if (leaderId !== null && !isUuid(leaderId)) {
    return fail(400, "INVALID_LEADER_ID", "Noto‘g‘ri leaderId");
  }

  try {
    const { data: grp, error: grpErr } = await svc
      .from("groups")
      .select("id, organization_id")
      .eq("id", groupId)
      .maybeSingle();

    if (grpErr) {
      console.error("manage-group-leader group lookup error:", grpErr);
      return fail(500, "DB_ERROR", "Guruhni tekshirib bo‘lmadi");
    }
    if (!grp) return fail(404, "GROUP_NOT_FOUND", "Guruh topilmadi");
    if (grp.organization_id !== auth.organizationId) {
      return fail(403, "ORG_MISMATCH", "Boshqa tashkilot guruhini o‘zgartirish mumkin emas");
    }

    if (leaderId !== null) {
      const { data: leaderProf, error: leaderErr } = await svc
        .from("profiles")
        .select("id, role, organization_id, is_active")
        .eq("id", leaderId)
        .maybeSingle();

      if (leaderErr) {
        console.error("manage-group-leader leader lookup error:", leaderErr);
        return fail(500, "DB_ERROR", "Guruh rahbari profilini tekshirib bo‘lmadi");
      }
      if (!leaderProf) return fail(404, "LEADER_NOT_FOUND", "Foydalanuvchi topilmadi");
      if (leaderProf.organization_id !== auth.organizationId) {
        return fail(403, "ORG_MISMATCH", "Boshqa tashkilot xodimini guruh rahbari qilib bo‘lmaydi");
      }
      if (!leaderProf.is_active) {
        return fail(400, "INACTIVE_USER", "Nofaol foydalanuvchini guruh rahbari qilib bo‘lmaydi");
      }
        if (leaderProf.role === "admin" || leaderProf.role === "student") {
          return fail(400, "INVALID_ROLE", "Bu roldagi foydalanuvchini guruh rahbari qilib bo‘lmaydi");
        }

      const { error: clearPrevErr } = await svc
        .from("profiles")
        .update({ group_id: null })
        .eq("group_id", groupId)
        .eq("organization_id", auth.organizationId)
        .neq("id", leaderId);
      if (clearPrevErr) {
        console.error("manage-group-leader clear previous error:", clearPrevErr);
        return fail(500, "DB_ERROR", "Avvalgi guruh rahbarini bo‘shatib bo‘lmadi");
      }

      const { error: setLeaderErr } = await svc
        .from("profiles")
        .update({ group_id: groupId, role: "group_leader" })
        .eq("id", leaderId)
        .eq("organization_id", auth.organizationId);
      if (setLeaderErr) {
        console.error("manage-group-leader set leader error:", setLeaderErr);
          await svc.from("profiles").update({ group_id: null }).eq("group_id", groupId).eq("organization_id", auth.organizationId).catch(() => {});
        return fail(500, "DB_ERROR", "Guruh rahbarini biriktirib bo‘lmadi");
      }
    } else {
      const { error: unassignErr } = await svc
        .from("profiles")
        .update({ group_id: null })
        .eq("group_id", groupId)
        .eq("organization_id", auth.organizationId);
      if (unassignErr) {
        console.error("manage-group-leader unassign error:", unassignErr);
        return fail(500, "DB_ERROR", "Guruh rahbarini bo‘shatib bo‘lmadi");
      }
    }

    return json(200, { ok: true, groupId, leaderId });
  } catch (e) {
    console.error("manage-group-leader unexpected error:", e);
    return fail(500, "INTERNAL", "Kutilmagan xatolik yuz berdi");
  }
});
