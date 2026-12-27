import { corsHeaders, fail, json, readJson, requireAdmin, serviceClient } from "../_shared/common.ts";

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
  if (!auth.organizationId) {
    return fail(403, "MISSING_ORG", "Administratorga tashkilot biriktirilmagan");
  }

  try {
    const [{ data: profiles, error: profErr }, { data: groups, error: grpErr }] = await Promise.all([
      svc
        .from("profiles")
        .select("id, full_name, role, group_id, is_active, organization_id, created_at")
        .eq("organization_id", auth.organizationId)
        .order("created_at", { ascending: false }),
      svc
        .from("groups")
        .select("id, name, course, is_active, organization_id")
        .eq("organization_id", auth.organizationId)
        .order("name", { ascending: true }),
    ]);

    if (profErr || grpErr) {
      console.error("list-users query error:", profErr ?? grpErr);
      return fail(500, "DB_ERROR", "Ma’lumotlarni o‘qib bo‘lmadi");
    }

    const orgProfileIds = new Set((profiles ?? []).map((p: { id: string }) => p.id));
    const emailById = new Map<string, string>();
    let page = 1;
    const perPage = 200;

    while (page <= 20 && emailById.size < orgProfileIds.size) {
      const { data: authUsers, error: authErr } = await svc.auth.admin.listUsers({ page, perPage });
      if (authErr || !authUsers?.users?.length) break;
      for (const u of authUsers.users) {
        if (orgProfileIds.has(u.id)) {
          emailById.set(u.id, u.email ?? "");
        }
      }
      if (authUsers.users.length < perPage) break;
      page++;
    }

    const users = (profiles ?? []).map((p: Record<string, unknown>) => ({
      ...p,
      email: emailById.get(String(p.id)) ?? "",
    }));

    return json(200, {
      users,
      groups: groups ?? [],
      organization_id: auth.organizationId,
    });
  } catch (e) {
    console.error("list-users unexpected error:", e);
    return fail(500, "INTERNAL", "Kutilmagan xatolik yuz berdi");
  }
});
