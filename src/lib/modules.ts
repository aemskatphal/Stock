// Central catalog of user-facing modules that can be granted per-org.
// Keep in sync with the sidebar nav in src/routes/_authenticated/route.tsx.
import type { Org } from "./department";

export type ModuleKey =
  | "dashboard"
  | "master"
  | "stock"
  | "purchases"
  | "issue"
  | "requests"
  | "history"
  | "returns"
  | "orders"
  | "reports";

export const MODULES: { key: ModuleKey; label: string; to: string }[] = [
  { key: "dashboard", label: "Dashboard", to: "/dashboard" },
  { key: "master", label: "Master", to: "/master" },
  { key: "stock", label: "Stock", to: "/stock" },
  { key: "purchases", label: "Purchases", to: "/purchases" },
  { key: "issue", label: "Issue material", to: "/issue" },
  { key: "requests", label: "Requests", to: "/requests" },
  { key: "history", label: "Issue History", to: "/history" },
  { key: "returns", label: "Return", to: "/returns" },
  { key: "orders", label: "Order Stock", to: "/orders" },
  { key: "reports", label: "Reports", to: "/reports" },
];

export const ALL_MODULE_KEYS: ModuleKey[] = MODULES.map((m) => m.key);

export type ModulePermissions = Partial<Record<Org, ModuleKey[]>>;

/**
 * Returns the set of allowed module keys for a user in the given org.
 * - admins: all modules
 * - user with no entry for that org: all modules (default open)
 * - user with an entry (even empty array): only the listed keys
 */
export function allowedModulesFor(
  isAdmin: boolean,
  perms: ModulePermissions | null | undefined,
  org: Org,
): Set<ModuleKey> {
  if (isAdmin) return new Set(ALL_MODULE_KEYS);
  const entry = perms?.[org];
  if (!entry) return new Set(ALL_MODULE_KEYS);
  return new Set(entry);
}
