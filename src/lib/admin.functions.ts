import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

const orgEnum = z.enum(["sanstha", "pharmacy", "school"]);

async function ensureCallerAdmin(ctx: any) {
  const { data, error } = await ctx.supabase.rpc("has_role", { _user_id: ctx.userId, _role: "admin" });
  if (error || !data) throw new Error("Forbidden");
}

async function auditAdmin(ctx: any, action: string, target: string | null, details: Record<string, any>) {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await (supabaseAdmin as any).from("audit_log").insert({
      org: null,
      user_id: ctx.userId,
      user_email: ctx.claims?.email ?? null,
      action, target, details,
    });
  } catch (e) {
    // Never let auditing break admin actions.
    // eslint-disable-next-line no-console
    console.warn("[audit-admin] failed", e);
  }
}

export const createUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    email: z.string().email(),
    password: z.string().min(6),
    full_name: z.string().min(1),
    role: z.enum(["admin", "user"]),
    assigned_org: orgEnum.nullable().optional(),
  }).parse(d))
  .handler(async ({ data, context }) => {
    await ensureCallerAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: created, error } = await (supabaseAdmin as any).auth.admin.createUser({
      email: data.email, password: data.password, email_confirm: true,
      user_metadata: { full_name: data.full_name, assigned_org: data.assigned_org ?? "" },
    });
    if (error) throw new Error(error.message);
    if (data.role === "admin") {
      await (supabaseAdmin as any).from("user_roles").upsert({ user_id: created.user!.id, role: "admin" }, { onConflict: "user_id,role", ignoreDuplicates: true });
    }
    await (supabaseAdmin as any).from("profiles").update({
      full_name: data.full_name,
      assigned_org: data.assigned_org ?? null,
    }).eq("id", created.user!.id);
    await auditAdmin(context, "create_user", created.user!.id, { email: data.email, full_name: data.full_name, role: data.role, assigned_org: data.assigned_org ?? null });
    return { ok: true, id: created.user!.id };
  });

export const setRole = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    user_id: z.string().uuid(),
    role: z.enum(["admin", "user"]),
    enable: z.boolean(),
  }).parse(d))
  .handler(async ({ data, context }) => {
    await ensureCallerAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    if (data.enable) {
      await (supabaseAdmin as any).from("user_roles").upsert({ user_id: data.user_id, role: data.role }, { onConflict: "user_id,role", ignoreDuplicates: true });
    } else {
      await (supabaseAdmin as any).from("user_roles").delete().eq("user_id", data.user_id).eq("role", data.role);
    }
    await auditAdmin(context, "set_role", data.user_id, { role: data.role, enable: data.enable });
    return { ok: true };
  });

export const setAssignedOrg = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    user_id: z.string().uuid(),
    assigned_org: orgEnum.nullable(),
  }).parse(d))
  .handler(async ({ data, context }) => {
    await ensureCallerAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await (supabaseAdmin as any).from("profiles").update({ assigned_org: data.assigned_org }).eq("id", data.user_id);
    return { ok: true };
  });

export const setAssignedOrgs = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    user_id: z.string().uuid(),
    orgs: z.array(orgEnum),
  }).parse(d))
  .handler(async ({ data, context }) => {
    await ensureCallerAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const uniq = Array.from(new Set(data.orgs));
    // Keep the legacy single column in sync with the first entry so older
    // policies / older code paths continue to work.
    await (supabaseAdmin as any).from("profiles").update({
      assigned_orgs: uniq.length ? uniq : null,
      assigned_org: uniq[0] ?? null,
    }).eq("id", data.user_id);
    await auditAdmin(context, "set_assigned_orgs", data.user_id, { orgs: uniq });
    return { ok: true };
  });

export const updateUserProfile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    user_id: z.string().uuid(),
    email: z.string().email().optional(),
    full_name: z.string().min(1).optional(),
  }).parse(d))
  .handler(async ({ data, context }) => {
    await ensureCallerAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    if (data.email) {
      const { error } = await (supabaseAdmin as any).auth.admin.updateUserById(data.user_id, {
        email: data.email, email_confirm: true,
      });
      if (error) throw new Error(error.message);
    }
    const patch: any = {};
    if (data.email) patch.email = data.email;
    if (data.full_name) patch.full_name = data.full_name;
    if (Object.keys(patch).length > 0) {
      await (supabaseAdmin as any).from("profiles").update(patch).eq("id", data.user_id);
    }
    await auditAdmin(context, "update_user", data.user_id, patch);
    return { ok: true };
  });

export const deleteUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ user_id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    await ensureCallerAdmin(context);
    if (data.user_id === context.userId) throw new Error("Cannot delete yourself");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: victim } = await (supabaseAdmin as any).auth.admin.getUserById(data.user_id);
    const email = victim?.user?.email ?? null;
    const { error } = await (supabaseAdmin as any).auth.admin.deleteUser(data.user_id);
    if (error) throw new Error(error.message);
    await auditAdmin(context, "delete_user", data.user_id, { email });
    return { ok: true };
  });

export const listUsers = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await ensureCallerAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    // Run the three admin reads in parallel — this was the single biggest
    // reason /users felt slow (three sequential round-trips).
    const [{ data: list }, { data: roles }, { data: profiles }] = await Promise.all([
      (supabaseAdmin as any).auth.admin.listUsers({ page: 1, perPage: 500 }),
      (supabaseAdmin as any).from("user_roles").select("user_id,role"),
      (supabaseAdmin as any).from("profiles").select("id,full_name,assigned_org,assigned_orgs,module_permissions"),
    ]);
    const profileById = new Map<string, any>((profiles ?? []).map((p: any) => [p.id, p]));
    const rolesByUser = new Map<string, string[]>();
    for (const r of (roles ?? []) as any[]) {
      const arr = rolesByUser.get(r.user_id) ?? [];
      arr.push(r.role);
      rolesByUser.set(r.user_id, arr);
    }
    return list.users.map((u: any) => {
      const prof = profileById.get(u.id);
      return {
        id: u.id,
        email: u.email,
        created_at: u.created_at,
        full_name: prof?.full_name || "",
        assigned_org: prof?.assigned_org || null,
        assigned_orgs: (prof?.assigned_orgs ?? []) as string[],
        module_permissions: (prof?.module_permissions ?? {}) as Record<string, string[]>,
        roles: rolesByUser.get(u.id) ?? [],
      };
    });
  });

export const setModulePermissions = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    user_id: z.string().uuid(),
    org: orgEnum,
    modules: z.array(z.string()),
  }).parse(d))
  .handler(async ({ data, context }) => {
    await ensureCallerAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: prof } = await (supabaseAdmin as any)
      .from("profiles").select("module_permissions").eq("id", data.user_id).maybeSingle();
    const perms = (prof?.module_permissions ?? {}) as Record<string, string[]>;
    perms[data.org] = Array.from(new Set(data.modules));
    await (supabaseAdmin as any).from("profiles")
      .update({ module_permissions: perms }).eq("id", data.user_id);
    await auditAdmin(context, "set_module_permissions", data.user_id, { org: data.org, modules: perms[data.org] });
    return { ok: true };
  });

export const clearModulePermissions = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    user_id: z.string().uuid(),
    org: orgEnum,
  }).parse(d))
  .handler(async ({ data, context }) => {
    await ensureCallerAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: prof } = await (supabaseAdmin as any)
      .from("profiles").select("module_permissions").eq("id", data.user_id).maybeSingle();
    const perms = (prof?.module_permissions ?? {}) as Record<string, string[]>;
    delete perms[data.org];
    await (supabaseAdmin as any).from("profiles")
      .update({ module_permissions: perms }).eq("id", data.user_id);
    await auditAdmin(context, "clear_module_permissions", data.user_id, { org: data.org });
    return { ok: true };
  });
