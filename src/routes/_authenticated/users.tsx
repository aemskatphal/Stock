import { createFileRoute, redirect } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { createUser, deleteUser, listUsers, setRole, setAssignedOrgs, updateUserProfile, setModulePermissions, clearModulePermissions } from "@/lib/admin.functions";
import { supabase } from "@/integrations/supabase/client";
import { useState } from "react";
import { toast } from "sonner";
import { Plus, Trash2, X, ShieldCheck, Pencil } from "lucide-react";
import { ORG_LIST, ORG_META, type Org } from "@/lib/department";
import { MODULES, ALL_MODULE_KEYS, type ModuleKey } from "@/lib/modules";
import { usePagination, PageSizeSelect, PaginationBar } from "@/lib/pagination";

export const Route = createFileRoute("/_authenticated/users")({
  head: () => ({ meta: [{ title: "Users — School / College / Sanstha" }] }),
  beforeLoad: async ({ context }) => {
    const { data } = await (supabase as any).from("user_roles").select("role").eq("user_id", (context as any).user.id).eq("role","admin").maybeSingle();
    if (!data) throw redirect({ to: "/dashboard" });
  },
  component: UsersPage,
});

function UsersPage() {
  const qc = useQueryClient();
  const list = useServerFn(listUsers);
  const add = useServerFn(createUser);
  const setR = useServerFn(setRole);
  const setOrgs = useServerFn(setAssignedOrgs);
  const del = useServerFn(deleteUser);

  const { data = [], isLoading } = useQuery({
    queryKey: ["users"],
    queryFn: async () => await list(),
    staleTime: 5 * 60_000,
    placeholderData: (prev) => prev,
  });

  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<any | null>(null);
  const [changingPw, setChangingPw] = useState(false);
  const [orgFilter, setOrgFilter] = useState<"all" | Org>("all");
  const [permsFor, setPermsFor] = useState<any | null>(null);

  async function toggleAdmin(u: any) {
    const enable = !u.roles.includes("admin");
    await setR({ data: { user_id: u.id, role: "admin", enable } });
    qc.invalidateQueries({ queryKey: ["users"] });
    toast.success(enable ? "Granted admin" : "Removed admin");
  }
  async function toggleOrg(u: any, org: Org) {
    const cur = new Set<Org>((u.assigned_orgs ?? []) as Org[]);
    if (u.assigned_org && !cur.has(u.assigned_org)) cur.add(u.assigned_org);
    if (cur.has(org)) cur.delete(org); else cur.add(org);
    await setOrgs({ data: { user_id: u.id, orgs: Array.from(cur) } });
    qc.invalidateQueries({ queryKey: ["users"] });
  }
  async function remove(u: any) {
    if (!confirm(`Delete ${u.email}?`)) return;
    try { await del({ data: { user_id: u.id } }); toast.success("Deleted"); qc.invalidateQueries({ queryKey: ["users"] }); }
    catch (e: any) { toast.error(e.message); }
  }

  function orgSet(u: any): Set<Org> {
    const s = new Set<Org>((u.assigned_orgs ?? []) as Org[]);
    if (u.assigned_org) s.add(u.assigned_org);
    return s;
  }

  const filtered = orgFilter === "all"
    ? data
    : (data as any[]).filter((u) => orgSet(u).has(orgFilter));
  const { page, setPage, pageSize, setPageSize, paged, total, totalPages } =
    usePagination(filtered as any[], 50);

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold">Users</h1>
          <p className="text-sm text-muted-foreground">Manage staff accounts, roles, and which organizations each user can access.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <PageSizeSelect value={pageSize} onChange={setPageSize} />
          <select value={orgFilter} onChange={(e) => setOrgFilter(e.target.value as any)} className="rounded-md border bg-background px-3 py-2 text-sm">
            <option value="all">All departments</option>
            {ORG_LIST.map((o) => <option key={o} value={o}>{ORG_META[o].short}</option>)}
          </select>
          <button onClick={() => setChangingPw(true)} className="inline-flex items-center gap-1.5 rounded-md border px-3 py-2 text-sm hover:bg-muted">Change my password</button>
          <button onClick={() => setAdding(true)} className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-2 text-sm text-primary-foreground"><Plus className="h-4 w-4" /> Add user</button>
        </div>
      </header>

      <div className="overflow-x-auto rounded-lg border bg-card">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-left text-xs uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="px-4 py-2">Name</th>
              <th className="px-3 py-2">Email</th>
              <th className="px-3 py-2">Role</th>
              <th className="px-3 py-2">Organizations</th>
              <th className="px-3 py-2">Created</th>
              <th className="px-3 py-2"></th>
            </tr>
          </thead>
          <tbody>
            {isLoading && <tr><td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">Loading…</td></tr>}
            {paged.map((u: any) => {
              const isAdmin = u.roles.includes("admin");
              const orgs = orgSet(u);
              return (
                <tr key={u.id} className="border-t">
                  <td className="px-4 py-2 font-medium">{u.full_name || "—"}</td>
                  <td className="px-3 py-2">{u.email}</td>
                  <td className="px-3 py-2">
                    <button onClick={() => toggleAdmin(u)} className={`rounded px-2 py-0.5 text-xs ${isAdmin ? "bg-primary/15 text-primary" : "bg-muted text-muted-foreground"}`}>
                      {isAdmin ? "Admin" : "User"}
                    </button>
                  </td>
                  <td className="px-3 py-2">
                    {isAdmin ? (
                      <span className="text-xs text-muted-foreground italic">All organizations</span>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {ORG_LIST.map((o) => {
                          const on = orgs.has(o);
                          const m = ORG_META[o];
                          return (
                            <label
                              key={o}
                              title={`${m.name} — click to toggle`}
                              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] transition ${on ? "text-white" : "text-muted-foreground bg-background hover:bg-muted"}`}
                              style={on ? { backgroundColor: m.accent, borderColor: m.accent } : undefined}
                            >
                              <input
                                type="checkbox"
                                className="h-3 w-3 accent-current"
                                checked={on}
                                onChange={() => toggleOrg(u, o)}
                              />
                              <span>{m.short}</span>
                            </label>
                          );
                        })}
                      </div>
                    )}
                  </td>
                  <td className="px-3 py-2 text-muted-foreground">{new Date(u.created_at).toLocaleDateString()}</td>
                  <td className="px-3 py-2">
                    <div className="flex items-center justify-end gap-1">
                      <button
                        onClick={() => setEditing(u)}
                        title="Edit name / email"
                        className="rounded p-1.5 hover:bg-muted"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      {!isAdmin && (
                        <button
                          onClick={() => setPermsFor(u)}
                          title="Module access"
                          className="inline-flex items-center gap-1 rounded border px-2 py-1 text-xs hover:bg-muted"
                        >
                          <ShieldCheck className="h-3.5 w-3.5" /> Modules
                        </button>
                      )}
                      {!isAdmin && (
                        <button onClick={() => remove(u)} className="rounded p-1.5 text-destructive hover:bg-destructive/10"><Trash2 className="h-4 w-4" /></button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
            {!isLoading && filtered.length === 0 && <tr><td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">No users match this filter.</td></tr>}
          </tbody>
        </table>
        <PaginationBar page={page} totalPages={totalPages} total={total} pageSize={pageSize} onPageChange={setPage} />
      </div>

      {adding && <AddUser onClose={() => setAdding(false)} add={add} qc={qc} />}
      {editing && <EditUser user={editing} onClose={() => setEditing(null)} qc={qc} />}
      {changingPw && <ChangePassword onClose={() => setChangingPw(false)} />}
      {permsFor && <ModulesDialog user={permsFor} onClose={() => setPermsFor(null)} qc={qc} />}
    </div>
  );
}

function EditUser({ user, onClose, qc }: { user: any; onClose: () => void; qc: any }) {
  const upd = useServerFn(updateUserProfile);
  const [full_name, setFullName] = useState<string>(user.full_name || "");
  const [email, setEmail] = useState<string>(user.email || "");
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!full_name.trim()) { toast.error("Name is required"); return; }
    if (!email.trim()) { toast.error("Email is required"); return; }
    setBusy(true);
    try {
      const payload: any = { user_id: user.id };
      if (full_name.trim() !== (user.full_name || "")) payload.full_name = full_name.trim();
      if (email.trim().toLowerCase() !== (user.email || "").toLowerCase()) payload.email = email.trim();
      await upd({ data: payload });
      toast.success("User updated");
      qc.invalidateQueries({ queryKey: ["users"] });
      onClose();
    } catch (e: any) { toast.error(e.message); }
    finally { setBusy(false); }
  }
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4">
      <form onSubmit={submit} className="w-full max-w-md rounded-xl border bg-card p-6 shadow-lg">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-semibold">Edit user</h2>
          <button type="button" onClick={onClose}><X className="h-4 w-4" /></button>
        </div>
        <div className="mt-4 grid gap-3">
          <label className="grid gap-1 text-xs">
            <span className="uppercase tracking-wide text-muted-foreground">Full name</span>
            <input required value={full_name} onChange={(e) => setFullName(e.target.value)} className="rounded border bg-background px-3 py-2 text-sm" />
          </label>
          <label className="grid gap-1 text-xs">
            <span className="uppercase tracking-wide text-muted-foreground">Email</span>
            <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="rounded border bg-background px-3 py-2 text-sm" />
          </label>
          <button disabled={busy} className="mt-1 rounded-md bg-primary py-2.5 font-medium text-primary-foreground disabled:opacity-60">{busy ? "Saving…" : "Save changes"}</button>
        </div>
      </form>
    </div>
  );
}


function AddUser({ onClose, add, qc }: any) {
  const setPerms = useServerFn(setModulePermissions);
  const setOrgs = useServerFn(setAssignedOrgs);
  const [f, setF] = useState({
    full_name: "",
    email: "",
    password: "",
    role: "user" as "admin"|"user",
  });
  // Selected organizations (1..3). Defaults to School.
  const [orgs, setOrgsState] = useState<Set<Org>>(() => new Set<Org>(["school"]));
  // Per-org module keys (defaults to all).
  const [modulesPerOrg, setModulesPerOrg] = useState<Record<Org, Set<ModuleKey>>>({
    school: new Set(ALL_MODULE_KEYS),
    pharmacy: new Set(ALL_MODULE_KEYS),
    sanstha: new Set(ALL_MODULE_KEYS),
  });
  const [busy, setBusy] = useState(false);

  function toggleOrg(o: Org) {
    const next = new Set(orgs);
    if (next.has(o)) next.delete(o); else next.add(o);
    setOrgsState(next);
  }
  function toggleModule(o: Org, k: ModuleKey) {
    const next = new Set(modulesPerOrg[o]);
    if (next.has(k)) next.delete(k); else next.add(k);
    setModulesPerOrg({ ...modulesPerOrg, [o]: next });
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true);
    try {
      const orgList = Array.from(orgs);
      const primary = orgList[0] ?? null;
      const res: any = await add({ data: {
        full_name: f.full_name, email: f.email, password: f.password, role: f.role,
        assigned_org: primary,
      }});
      // Persist the full multi-org assignment for non-admins.
      if (res?.id && f.role === "user" && orgList.length > 0) {
        await setOrgs({ data: { user_id: res.id, orgs: orgList } });
        // Save per-org module restrictions (if any org has restricted set).
        for (const o of orgList) {
          const mods = modulesPerOrg[o];
          if (mods.size !== ALL_MODULE_KEYS.length) {
            await setPerms({ data: { user_id: res.id, org: o, modules: Array.from(mods) } });
          }
        }
      }
      toast.success("User created"); qc.invalidateQueries({ queryKey: ["users"] }); onClose();
    }
    catch (e: any) { toast.error(e.message); }
    finally { setBusy(false); }
  }

  const showModules = f.role === "user" && orgs.size > 0;

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4 overflow-y-auto">
      <form onSubmit={submit} className="my-8 w-full max-w-lg rounded-xl border bg-card p-6 shadow-lg">
        <div className="flex items-center justify-between"><h2 className="font-display text-lg font-semibold">Add user</h2><button type="button" onClick={onClose}><X className="h-4 w-4" /></button></div>
        <div className="mt-4 grid gap-3">
          <input required placeholder="Full name" value={f.full_name} onChange={e=>setF({...f, full_name:e.target.value})} className="rounded border bg-background px-3 py-2" />
          <input required type="email" placeholder="Email" value={f.email} onChange={e=>setF({...f, email:e.target.value})} className="rounded border bg-background px-3 py-2" />
          <input required type="password" placeholder="Temporary password" value={f.password} onChange={e=>setF({...f, password:e.target.value})} className="rounded border bg-background px-3 py-2" />
          <label className="grid gap-1 text-xs">
            <span className="uppercase tracking-wide text-muted-foreground">Role</span>
            <select value={f.role} onChange={e=>setF({...f, role: e.target.value as any})} className="rounded border bg-background px-3 py-2 text-sm">
              <option value="user">User (choose one or more departments)</option>
              <option value="admin">Admin (all departments)</option>
            </select>
          </label>

          {f.role === "user" && (
            <div className="rounded-md border bg-muted/30 p-3">
              <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Organizations ({orgs.size} selected)
              </div>
              <p className="mb-2 text-[11px] text-muted-foreground">Tick every organization this user should be able to access.</p>
              <div className="grid gap-1.5">
                {ORG_LIST.map((o) => {
                  const m = ORG_META[o];
                  const checked = orgs.has(o);
                  return (
                    <label key={o} className={`flex cursor-pointer items-center gap-2 rounded border bg-background px-2.5 py-1.5 text-xs transition ${checked ? "border-primary/40 bg-primary/5" : "hover:bg-muted"}`}>
                      <input type="checkbox" checked={checked} onChange={() => toggleOrg(o)} className="h-4 w-4 accent-primary" />
                      <span className="text-base">{m.emoji}</span>
                      <span className="truncate font-medium">{m.short}</span>
                      <span className="ml-auto truncate text-[10px] text-muted-foreground">{m.name}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          {showModules && Array.from(orgs).map((o) => (
            <div key={o} className="rounded-md border bg-muted/30 p-3">
              <div className="mb-2 flex items-center justify-between">
                <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Module access for {ORG_META[o].short}
                </div>
                <div className="flex gap-2 text-xs">
                  <button type="button" onClick={() => setModulesPerOrg({ ...modulesPerOrg, [o]: new Set(ALL_MODULE_KEYS) })} className="rounded border bg-background px-2 py-0.5 hover:bg-muted">All</button>
                  <button type="button" onClick={() => setModulesPerOrg({ ...modulesPerOrg, [o]: new Set() })} className="rounded border bg-background px-2 py-0.5 hover:bg-muted">None</button>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {MODULES.map((m) => {
                  const checked = modulesPerOrg[o].has(m.key);
                  return (
                    <label key={m.key} className={`flex cursor-pointer items-center gap-2 rounded border bg-background px-2.5 py-1.5 text-xs transition ${checked ? "border-primary/40 bg-primary/5" : "hover:bg-muted"}`}>
                      <input type="checkbox" checked={checked} onChange={() => toggleModule(o, m.key)} className="h-4 w-4 accent-primary" />
                      <span className="truncate">{m.label}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          ))}

          <button disabled={busy} className="mt-1 rounded-md bg-primary py-2.5 font-medium text-primary-foreground disabled:opacity-60">{busy?"Creating…":"Create user"}</button>
        </div>
      </form>
    </div>
  );
}


function ChangePassword({ onClose }: { onClose: () => void }) {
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
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4">
      <form onSubmit={submit} className="w-full max-w-md rounded-xl border bg-card p-6 shadow-lg">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-semibold">Change my password</h2>
          <button type="button" onClick={onClose}><X className="h-4 w-4" /></button>
        </div>
        <div className="mt-4 grid gap-3">
          <input required type="password" placeholder="New password" value={pw} onChange={e=>setPw(e.target.value)} className="rounded border bg-background px-3 py-2" />
          <input required type="password" placeholder="Confirm new password" value={confirm} onChange={e=>setConfirm(e.target.value)} className="rounded border bg-background px-3 py-2" />
          <button disabled={busy} className="mt-1 rounded-md bg-primary py-2.5 font-medium text-primary-foreground disabled:opacity-60">{busy?"Updating…":"Update password"}</button>
        </div>
      </form>
    </div>
  );
}

function ModulesDialog({ user, onClose, qc }: { user: any; onClose: () => void; qc: any }) {
  const save = useServerFn(setModulePermissions);
  const clear = useServerFn(clearModulePermissions);
  // Which org tab is being edited. Default to the user's assigned org (if any).
  const initialOrg: Org = (user.assigned_org as Org) || "school";
  const [org, setOrg] = useState<Org>(initialOrg);
  // Local editable copy of permissions.
  const [perms, setPerms] = useState<Record<string, string[]>>(
    () => ({ ...(user.module_permissions || {}) }),
  );
  const [busy, setBusy] = useState(false);

  const hasEntry = Object.prototype.hasOwnProperty.call(perms, org);
  const allowed = new Set<string>(hasEntry ? perms[org] : ALL_MODULE_KEYS);

  function toggle(key: ModuleKey) {
    const next = new Set(allowed);
    if (next.has(key)) next.delete(key); else next.add(key);
    setPerms({ ...perms, [org]: Array.from(next) as string[] });
  }
  function selectAll() { setPerms({ ...perms, [org]: [...ALL_MODULE_KEYS] as string[] }); }
  function selectNone() { setPerms({ ...perms, [org]: [] }); }

  async function submit() {
    setBusy(true);
    try {
      await save({ data: { user_id: user.id, org, modules: (perms[org] ?? ALL_MODULE_KEYS) as string[] } });
      toast.success(`Saved ${ORG_META[org].short} access for ${user.email}`);
      qc.invalidateQueries({ queryKey: ["users"] });
      onClose();
    } catch (e: any) { toast.error(e.message); }
    finally { setBusy(false); }
  }

  async function resetOrg() {
    setBusy(true);
    try {
      await clear({ data: { user_id: user.id, org } });
      toast.success(`Reset ${ORG_META[org].short} to full access`);
      qc.invalidateQueries({ queryKey: ["users"] });
      onClose();
    } catch (e: any) { toast.error(e.message); }
    finally { setBusy(false); }
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4">
      <div className="w-full max-w-lg rounded-xl border bg-card p-6 shadow-lg">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-display text-lg font-semibold">Module access</h2>
            <p className="text-xs text-muted-foreground">{user.full_name || user.email}</p>
          </div>
          <button type="button" onClick={onClose}><X className="h-4 w-4" /></button>
        </div>

        <div className="mt-4 flex gap-1 rounded-md border p-1">
          {ORG_LIST.map((o) => (
            <button
              key={o}
              onClick={() => setOrg(o)}
              className={`flex-1 rounded px-3 py-1.5 text-xs font-medium transition ${org === o ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted"}`}
            >
              {ORG_META[o].short}
            </button>
          ))}
        </div>

        <div className="mt-4 flex items-center justify-between text-xs text-muted-foreground">
          <span>
            {hasEntry
              ? `Custom access · ${allowed.size}/${ALL_MODULE_KEYS.length} modules`
              : "Default: full access (no restrictions)"}
          </span>
          <div className="flex gap-2">
            <button onClick={selectAll} className="rounded border px-2 py-1 hover:bg-muted">All</button>
            <button onClick={selectNone} className="rounded border px-2 py-1 hover:bg-muted">None</button>
          </div>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2">
          {MODULES.map((m) => {
            const checked = allowed.has(m.key);
            return (
              <label key={m.key} className={`flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm transition ${checked ? "border-primary/40 bg-primary/5" : "hover:bg-muted"}`}>
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggle(m.key)}
                  className="h-4 w-4 accent-primary"
                />
                <span className="truncate">{m.label}</span>
              </label>
            );
          })}
        </div>

        <div className="mt-5 flex flex-wrap justify-between gap-2">
          <button
            onClick={resetOrg}
            disabled={busy || !hasEntry}
            className="rounded-md border px-3 py-2 text-sm text-muted-foreground hover:bg-muted disabled:opacity-40"
          >
            Reset to full access
          </button>
          <div className="flex gap-2">
            <button onClick={onClose} className="rounded-md border px-4 py-2 text-sm hover:bg-muted">Cancel</button>
            <button onClick={submit} disabled={busy} className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-60">
              {busy ? "Saving…" : "Save access"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
