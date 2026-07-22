import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

// Non-admin users with Stock module access need to delete items too.
// The existing RLS DELETE policy is admin-only, so we verify the caller can
// read the row (i.e. it's in an org they have access to) and then perform
// the delete via the service-role client which bypasses RLS.
export const deleteItem = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    // If the caller can SELECT the row through their session, they belong to
    // its org (can_access_org). Anything else is a forbidden target.
    const { data: row, error: selErr } = await (context as any).supabase
      .from("items")
      .select("id, org, name")
      .eq("id", data.id)
      .maybeSingle();
    if (selErr) throw new Error(selErr.message);
    if (!row) throw new Error("Not allowed");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await (supabaseAdmin as any).from("items").delete().eq("id", data.id);
    if (error) throw new Error(error.message);

    try {
      await (supabaseAdmin as any).from("audit_log").insert({
        org: row.org,
        user_id: (context as any).userId,
        user_email: (context as any).claims?.email ?? null,
        action: "delete_item",
        target: data.id,
        details: { item_name: row.name },
      });
    } catch { /* never let audit break the delete */ }

    return { ok: true };
  });
