// Central activity/audit logging helper.
// Every important user action (create / update / delete / issue / return /
// print / download / login / logout / role change) should call `logAudit()`
// so the Dashboard's "Show Daily Report" and the Reports > User-wise report
// can render a full activity timeline.
//
// Low-value actions (login, logout, exports, create_category, create_unit)
// are skipped to prevent the audit_log table from growing unnecessarily.
// Old audit entries older than 90 days are auto-cleaned once per day.
import { supabase } from "@/integrations/supabase/client";
import type { Org } from "./department";

let _org: Org | null = null;
export function setAuditOrg(o: Org | null) {
  _org = o;
}
export function getAuditOrg(): Org | null {
  return _org;
}

const SKIP_AUDIT_ACTIONS = new Set([
  "login",
  "logout",
  "export_pdf",
  "export_excel",
  "export_csv",
  "create_category",
  "create_unit",
]);

const AUDIT_RETENTION_DAYS = 90;

export async function logAudit(
  action: string,
  target?: string | null,
  details?: Record<string, any> | null,
  orgOverride?: Org | null,
) {
  if (SKIP_AUDIT_ACTIONS.has(action)) return;
  try {
    const { data } = await supabase.auth.getUser();
    const user = data.user;
    if (!user) return;
    const org = orgOverride ?? _org;
    await (supabase as any).from("audit_log").insert({
      org,
      user_id: user.id,
      user_email: user.email,
      action,
      target: target ?? null,
      details: details ?? null,
    });
  } catch (e) {
    // Never let auditing break user actions.
    // eslint-disable-next-line no-console
    console.warn("[audit] failed", e);
  }
}

let _cleanedToday = false;

export function scheduleAuditCleanup() {
  if (_cleanedToday) return;
  const lastRun = localStorage.getItem("audit_cleanup_date");
  const today = new Date().toISOString().slice(0, 10);
  if (lastRun === today) return;
  _cleanedToday = true;
  localStorage.setItem("audit_cleanup_date", today);
  const cutoff = new Date(Date.now() - AUDIT_RETENTION_DAYS * 86400000).toISOString();
  (supabase as any).from("audit_log")
    .delete()
    .lt("created_at", cutoff)
    .then(({ error }: any) => {
      if (error) console.warn("[audit] cleanup failed", error);
    });
}
