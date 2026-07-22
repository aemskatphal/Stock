// Central activity/audit logging helper.
// Every important user action (create / update / delete / issue / return /
// print / download / login / logout / role change) should call `logAudit()`
// so the Dashboard's "Show Daily Report" and the Reports > User-wise report
// can render a full activity timeline.
import { supabase } from "@/integrations/supabase/client";
import type { Org } from "./department";

let _org: Org | null = null;
export function setAuditOrg(o: Org | null) {
  _org = o;
}
export function getAuditOrg(): Org | null {
  return _org;
}

export async function logAudit(
  action: string,
  target?: string | null,
  details?: Record<string, any> | null,
  orgOverride?: Org | null,
) {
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
