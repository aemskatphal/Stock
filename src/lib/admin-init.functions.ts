import { createServerFn } from "@tanstack/react-start";

// Idempotently ensures the seeded admin account exists with the fixed credentials.
// Credentials live ONLY on the server. The function is safe to call from anywhere;
// it does nothing if the admin already exists.
export const ensureAdmin = createServerFn({ method: "POST" }).handler(async () => {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const ADMIN_EMAIL = "admin@sswps.org";
  const ADMIN_PASSWORD = "Sangy@123";

  // Look up by email via list (small instance)
  const { data: list, error: listErr } = await supabaseAdmin.auth.admin.listUsers({ page: 1, perPage: 200 });
  if (listErr) throw new Error(listErr.message);
  let user = list.users.find((u: any) => u.email?.toLowerCase() === ADMIN_EMAIL);

  if (!user) {
    const { data: created, error: createErr } = await supabaseAdmin.auth.admin.createUser({
      email: ADMIN_EMAIL,
      password: ADMIN_PASSWORD,
      email_confirm: true,
      user_metadata: { full_name: "Administrator" },
    });
    if (createErr) throw new Error(createErr.message);
    user = created.user!;
  }

  // Ensure admin role
  await supabaseAdmin.from("user_roles").upsert(
    { user_id: user.id, role: "admin" },
    { onConflict: "user_id,role", ignoreDuplicates: true },
  );
  // Ensure profile exists
  await supabaseAdmin.from("profiles").upsert({ id: user.id, email: ADMIN_EMAIL, full_name: "Administrator" });
  return { ok: true };
});
