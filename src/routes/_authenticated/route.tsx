import { createFileRoute, Link, Outlet, useNavigate, useRouterState, redirect } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useIsAdmin, useProfile } from "@/lib/use-auth";
import { LayoutDashboard, Package, ClipboardPlus, History, Inbox, BarChart3, Users, LogOut, Menu, X, Link2, KeyRound, ShoppingCart, ChevronDown, Check, Undo2, ClipboardList, Settings, Database } from "lucide-react";
import { useQueryClient, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { DepartmentContext, ORG_LIST, ORG_META, type Org, type DeptCtx } from "@/lib/department";
import { allowedModulesFor, type ModuleKey } from "@/lib/modules";
import { setAuditOrg, logAudit, scheduleAuditCleanup } from "@/lib/audit";
import { useIdleLogout } from "@/lib/use-idle-logout";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async () => {
    const { data } = await supabase.auth.getUser();
    if (!data.user) throw redirect({ to: "/auth" });
    return { user: data.user };
  },
  component: AppLayout,
});

const nav = [
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { to: "/master", label: "Master", icon: Database },
  { to: "/stock", label: "Stock", icon: Package },
  { to: "/purchases", label: "Purchases", icon: ShoppingCart },
  { to: "/issue", label: "Issue Material", icon: ClipboardPlus },
  { to: "/requests", label: "Requests", icon: Inbox },
  { to: "/history", label: "Issue History", icon: History },
  { to: "/returns", label: "Returns", icon: Undo2 },
  { to: "/orders", label: "Orders", icon: ClipboardList },
  { to: "/reports", label: "Reports", icon: BarChart3 },
] as const;

const adminNav = [
  { to: "/users", label: "User Management", icon: Users },
] as const;

const LS_ORG_KEY = "aems.current_org";

function AppLayout() {
  const { user } = Route.useRouteContext();
  const { data: isAdmin, isLoading: adminLoading } = useIsAdmin(user?.id);
  const { data: profile, isLoading: profileLoading } = useProfile(user?.id);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [changingPw, setChangingPw] = useState(false);
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  useEffect(() => { setOpen(false); }, [pathname]);

  useEffect(() => { scheduleAuditCleanup(); }, []);

  useIdleLogout(() => {
    qc.cancelQueries();
    qc.clear();
    setAuditOrg(null);
    navigate({ to: "/auth", replace: true });
  });

  const assigned = (profile?.assigned_org ?? null) as Org | null;
  const assignedList: Org[] = useMemo(() => {
    const arr = ((profile as any)?.assigned_orgs as Org[] | null) ?? [];
    const set = new Set<Org>(arr);
    if (assigned) set.add(assigned);
    return ORG_LIST.filter((o) => set.has(o));
  }, [profile, assigned]);
  const canSwitch = !!isAdmin || assignedList.length > 1;

  const [current, setCurrentState] = useState<Org>(() => {
    if (typeof window === "undefined") return "school";
    const stored = window.localStorage.getItem(LS_ORG_KEY);
    if (stored && (ORG_LIST as string[]).includes(stored)) return stored as Org;
    return "school";
  });

  const { data: pendingCount = 0 } = useQuery({
    queryKey: ["pending-requests-count", current],
    queryFn: async () => {
      const { count, error } = await supabase
        .from("material_requests")
        .select("id", { count: "exact", head: true })
        .eq("org", current)
        .eq("status", "pending");
      if (error) return 0;
      return count ?? 0;
    },
    refetchInterval: 30000,
  });

  useEffect(() => {
    if (adminLoading || profileLoading) return;
    if (isAdmin) return;
    if (assignedList.length === 0) {
      const forced = "school" as Org;
      setCurrentState(forced);
      try { window.localStorage.setItem(LS_ORG_KEY, forced); } catch {}
      return;
    }
    if (!assignedList.includes(current)) {
      const forced = assignedList[0];
      setCurrentState(forced);
      try { window.localStorage.setItem(LS_ORG_KEY, forced); } catch {}
    }
  }, [adminLoading, profileLoading, isAdmin, assignedList, current]);

  function setCurrent(o: Org) {
    if (o === current) return;
    setCurrentState(o);
    try { window.localStorage.setItem(LS_ORG_KEY, o); } catch {}
    setAuditOrg(o);
    qc.invalidateQueries({ refetchType: "active" });
  }

  useEffect(() => { setAuditOrg(current); }, [current]);

  const meta = ORG_META[current];
  const allowed = useMemo(() => allowedModulesFor(!!isAdmin, (profile as any)?.module_permissions, current), [isAdmin, profile, current]);
  useEffect(() => {
    if (adminLoading || profileLoading) return;
    if (isAdmin) return;
    const key = pathname.split("/")[1] as ModuleKey;
    if (!key) return;
    if (pathname === "/users" || pathname === "/settings") return;
    if (!allowed.has(key)) {
      const first = Array.from(allowed)[0];
      navigate({ to: first ? (`/${first}` as any) : "/dashboard" });
    }
  }, [pathname, allowed, isAdmin, adminLoading, profileLoading, navigate]);

  const brandPrefix: Record<Org, string> = { school: "AEMS", pharmacy: "CCOP", sanstha: "SSWPS" };
  const brandLogo: Record<Org, string> = {
    school: "/logo.png",
    pharmacy: "/logo-ccop.png",
    sanstha: "/logo-sswps.png",
  };

  const ctxValue: DeptCtx = useMemo(() => ({ current, setCurrent, assigned, assignedList, isAdmin: !!isAdmin, canSwitch, meta }), [current, assigned, assignedList, isAdmin, canSwitch, meta]);

  async function signOut() {
    await logAudit("logout", null, { email: user?.email });
    await qc.cancelQueries();
    qc.clear();
    await supabase.auth.signOut();
    setAuditOrg(null);
    toast.success("Signed out");
    navigate({ to: "/auth", replace: true });
  }

  async function copyRequestLink() {
    const url = `${window.location.origin}/request?d=${current}`;
    try { await navigator.clipboard.writeText(url); toast.success(`Public request link for ${meta.short} copied`); }
    catch { toast.info(url); }
  }

  const currentLabel = pathname.startsWith("/master")
    ? "Master"
    : [...nav, ...adminNav].find((n) => n.to === pathname)?.label ??
      (pathname === "/settings" ? "Settings" : "Dashboard");

  const SideNav = (
    <nav className="flex h-full flex-col">
      {/* Brand */}
      <div className="flex items-center gap-3 px-5 py-5 border-b border-border/50">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10">
          <img src={brandLogo[current]} alt="" className="h-7 w-7 object-contain" />
        </div>
        <div className="min-w-0">
          <div className="text-sm font-semibold tracking-tight truncate">{brandPrefix[current]}</div>
          <div className="text-[11px] text-muted-foreground truncate">{meta.short}</div>
        </div>
      </div>

      {/* Main nav */}
      <div className="flex-1 overflow-y-auto px-3 py-4">
        <div className="space-y-0.5">
          {nav.filter((n) => allowed.has(n.to.slice(1) as any)).map((n) => (
            <NavItem key={n.to} {...n} active={pathname === n.to || pathname.startsWith(`${n.to}/`)} badge={n.to === "/requests" ? pendingCount : undefined} />
          ))}
        </div>
        {isAdmin && (
          <>
            <div className="mt-5 mb-1.5 px-3 text-[10px] font-semibold uppercase tracking-widest text-muted-foreground/60">Admin</div>
            <div className="space-y-0.5">
              {adminNav.map((n) => <NavItem key={n.to} {...n} active={pathname === n.to} />)}
            </div>
          </>
        )}

        <button
          onClick={copyRequestLink}
          className="mt-4 flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        >
          <Link2 className="h-4 w-4" /> Copy public form link
        </button>
      </div>

      {/* User card */}
      <div className="border-t border-border/50 p-3">
        <div className="rounded-xl bg-accent/50 p-3">
          <div className="flex items-center gap-2.5">
            <div
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-white"
              style={{ backgroundColor: meta.accent }}
            >
              {(user?.email ?? "?").slice(0, 1).toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-xs font-medium text-foreground">{user?.email}</div>
              <div className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                {isAdmin ? "Super Admin" : `${assigned ? ORG_META[assigned].short : "Unassigned"}`}
              </div>
            </div>
          </div>
          <div className="mt-2.5 flex gap-1">
            <button
              onClick={() => setChangingPw(true)}
              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border bg-background px-2.5 py-1.5 text-[11px] font-medium text-muted-foreground transition-colors hover:text-foreground"
            >
              <KeyRound className="h-3 w-3" /> Password
            </button>
            <button
              onClick={signOut}
              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border bg-background px-2.5 py-1.5 text-[11px] font-medium text-muted-foreground transition-colors hover:text-destructive"
            >
              <LogOut className="h-3 w-3" /> Sign out
            </button>
          </div>
        </div>
      </div>
    </nav>
  );

  return (
    <DepartmentContext.Provider value={ctxValue}>
      <div className="min-h-screen bg-background md:grid md:grid-cols-[260px_1fr] md:grid-rows-[auto_1fr]">
        {/* Desktop sidebar */}
        <aside className="hidden bg-sidebar md:col-start-1 md:row-span-2 md:flex md:flex-col md:border-r md:overflow-y-auto">
          {SideNav}
        </aside>

        {/* Top bar */}
        <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b bg-card/80 px-5 py-3 backdrop-blur-md md:col-start-2 md:row-start-1">
          <div className="flex min-w-0 items-center gap-3">
            <img src={brandLogo[current]} alt="logo" className="h-8 w-8 rounded-lg object-contain bg-white border md:hidden" />
            <div className="flex items-center gap-1.5 text-sm">
              <span className="hidden text-muted-foreground sm:inline">{brandPrefix[current]}</span>
              <span className="hidden text-muted-foreground/40 sm:inline">/</span>
              <span className="truncate font-semibold text-foreground">{currentLabel}</span>
            </div>
          </div>
          <div className="flex items-center gap-2.5">
            {canSwitch ? (
              <OrgSwitcher current={current} onChange={setCurrent} options={isAdmin ? ORG_LIST : assignedList} />
            ) : (
              <div className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold" style={{ borderColor: meta.accent + "40", color: meta.accent, backgroundColor: meta.accent + "08" }}>
                <span>{meta.emoji}</span> {meta.short}
              </div>
            )}
            <div className="hidden h-8 w-8 place-items-center rounded-full text-xs font-semibold text-white sm:grid" style={{ backgroundColor: meta.accent }} title={user?.email ?? ""}>
              {(user?.email ?? "?").slice(0, 1).toUpperCase()}
            </div>
            <button onClick={() => setOpen(true)} className="rounded-lg border p-2 md:hidden"><Menu className="h-4 w-4" /></button>
          </div>
        </header>

        {/* Mobile sidebar overlay */}
        {open && (
          <div className="fixed inset-0 z-40 md:hidden">
            <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={() => setOpen(false)} />
            <div className="absolute inset-y-0 left-0 w-[280px] overflow-y-auto bg-sidebar shadow-2xl">
              <button onClick={() => setOpen(false)} className="absolute right-3 top-3 rounded-lg p-1.5 text-muted-foreground hover:bg-accent"><X className="h-4 w-4" /></button>
              {SideNav}
            </div>
          </div>
        )}

        {/* Main content */}
        <main className="min-w-0 bg-background md:col-start-2 md:row-start-2 md:p-6 lg:p-8 pb-20"><Outlet /></main>

        {/* Footer */}
        <footer className="fixed bottom-0 left-0 right-0 z-20 border-t bg-card/90 backdrop-blur-md text-center py-3 md:ml-[260px]">
          <p className="text-sm font-bold tracking-wide text-foreground">
            Sadguru Shree Wamanrao Pai Shikshan Sanstha's
          </p>
        </footer>
        {changingPw && <ChangePasswordModal onClose={() => setChangingPw(false)} />}
      </div>
    </DepartmentContext.Provider>
  );
}

function OrgSwitcher({ current, onChange, options }: { current: Org; onChange: (o: Org) => void; options?: Org[] }) {
  const [open, setOpen] = useState(false);
  const cur = ORG_META[current];
  const list = options && options.length > 0 ? options : ORG_LIST;
  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="inline-flex items-center gap-1.5 rounded-full border bg-background px-3 py-1.5 text-xs font-semibold shadow-sm transition-all hover:shadow-md"
        style={{ borderColor: cur.accent + "40", color: cur.accent, backgroundColor: cur.accent + "08" }}
      >
        <span className="text-sm leading-none">{cur.emoji}</span>
        <span>{cur.short}</span>
        <ChevronDown className={`h-3.5 w-3.5 transition-transform duration-200 ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="absolute right-0 z-50 mt-2 w-72 overflow-hidden rounded-xl border bg-card p-1.5 shadow-xl">
            <div className="px-3 pb-1.5 pt-2 text-[10px] font-semibold uppercase tracking-widest text-muted-foreground/60">
              Switch organization
            </div>
            {list.map((o) => {
              const m = ORG_META[o];
              const active = o === current;
              return (
                <button
                  key={o}
                  type="button"
                  onClick={() => { onChange(o); setOpen(false); }}
                  className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm transition-colors ${active ? "bg-accent" : "hover:bg-accent/60"}`}
                >
                  <span className="text-base leading-none">{m.emoji}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold" style={{ color: m.accent }}>{m.short}</span>
                    <span className="block truncate text-[11px] text-muted-foreground">{m.name}</span>
                  </span>
                  {active && <Check className="h-4 w-4 shrink-0" style={{ color: m.accent }} />}
                </button>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

function ChangePasswordModal({ onClose }: { onClose: () => void }) {
  const [pw, setPw] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (pw.length < 6) { toast.error("Password must be at least 6 characters"); return; }
    if (pw !== confirm) { toast.error("Passwords do not match"); return; }
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password: pw });
    setBusy(false);
    if (error) { toast.error(error.message); return; }
    toast.success("Password updated");
    onClose();
  }
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/50 backdrop-blur-sm p-4">
      <form onSubmit={submit} className="w-full max-w-md rounded-2xl border bg-card p-6 shadow-2xl">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-semibold">Change password</h2>
          <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-muted-foreground hover:bg-accent"><X className="h-4 w-4" /></button>
        </div>
        <div className="mt-5 grid gap-3">
          <input required type="password" placeholder="New password" value={pw} onChange={e => setPw(e.target.value)} className="rounded-lg border bg-background px-3 py-2.5 text-sm outline-none ring-ring/0 transition-shadow focus:ring-2" />
          <input required type="password" placeholder="Confirm new password" value={confirm} onChange={e => setConfirm(e.target.value)} className="rounded-lg border bg-background px-3 py-2.5 text-sm outline-none ring-ring/0 transition-shadow focus:ring-2" />
          <button disabled={busy} className="mt-1 rounded-lg bg-primary py-2.5 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-60">{busy ? "Updating…" : "Update password"}</button>
        </div>
      </form>
    </div>
  );
}

function NavItem({ to, label, icon: Icon, active, badge }: { to: string; label: string; icon: any; active: boolean; badge?: number }) {
  return (
    <Link
      to={to}
      className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
        active
          ? "bg-primary text-primary-foreground shadow-sm"
          : "text-muted-foreground hover:bg-accent hover:text-foreground"
      }`}
    >
      <Icon className="h-4 w-4 shrink-0" /> {label}
      {badge != null && badge > 0 && (
        <span className="ml-auto flex h-5 min-w-5 items-center justify-center rounded-full bg-red-500 px-1.5 text-[10px] font-bold text-white">
          {badge > 99 ? "99+" : badge}
        </span>
      )}
    </Link>
  );
}
