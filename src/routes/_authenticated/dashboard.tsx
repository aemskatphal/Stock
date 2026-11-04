import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useOrg } from "@/lib/department";
import {
  Package, Boxes, ClipboardCheck, AlertTriangle, Inbox,
  ShoppingCart, PackageCheck, PackageMinus, FileText, X, Plus,
} from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { downloadPdf } from "@/lib/exporters";
import { PageSkeleton } from "@/components/ui/page-skeleton";

const ChartsSection = lazy(() =>
  import("./-dashboard-charts").then((m) => ({ default: m.ChartsSection }))
);

export const Route = createFileRoute("/_authenticated/dashboard")({
  head: () => ({ meta: [{ title: "Dashboard — AEMS Stock" }] }),
  pendingComponent: PageSkeleton,
  component: Dashboard,
});

// ---------- Academic year helpers (June 1 → May 31) ----------
function academicYearRange(startYear: number) {
  const from = new Date(startYear, 5, 1, 0, 0, 0, 0);
  const to = new Date(startYear + 1, 4, 31, 23, 59, 59, 999);
  return { from, to };
}
function currentAcademicStartYear(now = new Date()) {
  return now.getMonth() >= 5 ? now.getFullYear() : now.getFullYear() - 1;
}
function buildAcademicYearOptions() {
  const cur = currentAcademicStartYear();
  const earliest = Math.min(cur - 5, 2020);
  const latest = Math.max(cur + 2, 2035);
  const years: { value: string; label: string }[] = [];
  for (let y = latest; y >= earliest; y--) {
    years.push({ value: String(y), label: `${y}-${y + 1}` });
  }
  return years;
}
function todayIso() { return new Date().toISOString().slice(0, 10); }



// ============================================================
function Dashboard() {
  const { current: org, meta } = useOrg();
  const ayOptions = useMemo(() => buildAcademicYearOptions(), []);
  const [ay, setAy] = useState<string>(String(currentAcademicStartYear()));
  const ayRange = useMemo(() => academicYearRange(Number(ay)), [ay]);
  const ayLabel = ayOptions.find((o) => o.value === ay)?.label ?? ay;

  // Section 2 dates (daily) — auto-refresh to today on mount
  const [from, setFrom] = useState<string>(todayIso());
  const [to, setTo] = useState<string>(todayIso());
  const [appliedFrom, setAppliedFrom] = useState<string>(todayIso());
  const [appliedTo, setAppliedTo] = useState<string>(todayIso());
  useEffect(() => {
    const t = todayIso();
    setFrom(t); setTo(t); setAppliedFrom(t); setAppliedTo(t);
  }, []);

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-foreground">Dashboard</h1>
          <p className="mt-0.5 text-sm text-muted-foreground">{meta.name}</p>
        </div>
        <div className="flex items-center gap-2 text-xs sm:text-sm text-muted-foreground">
          <span className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold" style={{ borderColor: meta.accent + "40", color: meta.accent, backgroundColor: meta.accent + "08" }}>
            {meta.emoji} {meta.short}
          </span>
          <span className="text-muted-foreground/60">·</span>
          <span className="font-medium">
            {new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}
          </span>
        </div>
      </header>

      {/* ROW 1 — Academic year (left) + 4 pastel stat cards (right) */}
      <div className="grid gap-4 lg:grid-cols-[280px_1fr]">
        <div className="rounded-xl border bg-card p-4 shadow-sm">
          <label className="block">
            <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Academic Year</span>
            <select
              value={ay}
              onChange={(e) => setAy(e.target.value)}
              className="mt-2 block w-full rounded-lg border bg-background px-3 py-2 text-sm"
            >
              {ayOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </label>
        </div>
        <AcademicYearCards range={ayRange} ayLabel={ayLabel} />
      </div>

      {/* ROW 2 — From/To (left) + circular-icon cards (right) */}
      <div className="grid gap-4 lg:grid-cols-[280px_1fr]">
        <div className="rounded-xl border bg-card p-4 shadow-sm space-y-3">
          <label className="block">
            <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">From</span>
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)}
              className="mt-1 block w-full rounded-lg border bg-background px-3 py-1.5 text-sm" />
          </label>
          <label className="block">
            <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">To</span>
            <input type="date" value={to} onChange={(e) => setTo(e.target.value)}
              className="mt-1 block w-full rounded-lg border bg-background px-3 py-1.5 text-sm" />
          </label>
          <button
            onClick={() => { setAppliedFrom(from); setAppliedTo(to); }}
            className="w-full rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90"
          >
            Show
          </button>
        </div>
        <DailyIconCards appliedFrom={appliedFrom} appliedTo={appliedTo} />
      </div>

      {/* Low Stock by Category */}
      <LowStockByCategoryCard />

      {/* Low Stock Alerts */}
      <LowStockAlertsCard />

      {/* ROW 3 — Daily report */}
      <DailyReportSection />

      {/* ROW 4 — Charts */}
      <Suspense fallback={<div className="h-80 animate-pulse rounded-xl border bg-card" />}>
        <ChartsSection from={appliedFrom} to={appliedTo} />
      </Suspense>
    </div>
  );
}

// ============================================================
// SECTION 1 — Academic-year stock cards
// ============================================================
type AyCardKey = "total" | "available" | "used" | "order";

function AcademicYearCards({ range, ayLabel }: { range: { from: Date; to: Date }; ayLabel: string }) {
  const { current: org, meta } = useOrg();
  const [open, setOpen] = useState<AyCardKey | null>(null);

  const { data: items = [] } = useQuery({
    queryKey: ["ay-items", org],
    queryFn: async () => {
      const { data, error } = await supabase.from("items").select("id,name,category,unit,quantity,min_quantity").eq("org", org).order("name");
      if (error) throw error; return data as any[];
    },
    staleTime: 30_000,
  });

  const { data: usedRows = [] } = useQuery({
    queryKey: ["ay-used", org],
    queryFn: async () => {
      const { data, error } = await (supabase.from("transactions")
        .select("quantity,item_id,items(name,category,unit)").eq("org", org) as any);
      if (error) throw error; return data as any[];
    },
  });

  const { data: orderRows = [] } = useQuery({
    queryKey: ["ay-order", org, range.from.toISOString(), range.to.toISOString()],
    queryFn: async () => {
      const { data, error } = await (supabase.from("purchases")
        .select("quantity,item_id,items(name,category,unit)").eq("org", org) as any)
        .gte("created_at", range.from.toISOString()).lte("created_at", range.to.toISOString());
      if (error) throw error; return data as any[];
    },
  });

  const { data: returnRows = [] } = useQuery({
    queryKey: ["ay-returns", org],
    queryFn: async () => {
      const { data, error } = await (supabase.from("returns")
        .select("quantity,item_id,items(name,category,unit)").eq("org", org) as any);
      if (error) return [] as any[];
      return data as any[];
    },
  });

  // NEW: Order Stock cards pull from the `orders` table (pending purchases logged in the Order module).
  const { data: orderTblRows = [] } = useQuery({
    queryKey: ["ay-orders-tbl", org, range.from.toISOString(), range.to.toISOString()],
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("orders")
        .select("item_name,category,quantity,order_date,status,budget_price,supplier,unit")
        .eq("org", org)
        .eq("status", "pending")
        .gte("order_date", range.from.toISOString().slice(0, 10))
        .lte("order_date", range.to.toISOString().slice(0, 10));
      if (error) return [] as any[];
      return data as any[];
    },
  });

  // Available Stock = current on-hand quantity across items
  const { availableStock, availableItems, usedAgg, usedTotal, orderAgg, orderTotal, orderTblAgg, orderTblTotal, totalStock } = useMemo(() => {
    const availableStock = items.reduce((s, i: any) => s + (i.quantity ?? 0), 0);
    const availableItems = items.filter((i: any) => i.quantity > 0);

    const usedAggRaw = aggregateByItem(usedRows);
    const returnAgg = aggregateByItem(returnRows);
    const orderAgg = aggregateByItem(orderRows);

    // Net used = issued - returned, per item
    const returnedByKey = new Map(returnAgg.map((r) => [r.name, r.qty]));
    const usedAgg = usedAggRaw
      .map((r) => ({ ...r, qty: Math.max(0, r.qty - (returnedByKey.get(r.name) ?? 0)) }))
      .filter((r) => r.qty > 0);
    const usedTotal = usedAgg.reduce((s, r) => s + r.qty, 0);
    const orderTotal = orderAgg.reduce((s, r) => s + r.qty, 0);

    // Order Stock (from orders table) — items pending purchase
    const orderTblAgg = orderTblRows
      .map((r: any) => ({ name: r.item_name, category: r.category, unit: r.unit ?? null, qty: r.quantity ?? 0 }))
      .sort((a, b) => b.qty - a.qty);
    const orderTblTotal = orderTblAgg.reduce((s, r) => s + r.qty, 0);

    // Total Stock = Available + Net Used
    const totalStock = availableStock + usedTotal;

    return { availableStock, availableItems, usedAgg, usedTotal, orderAgg, orderTotal, orderTblAgg, orderTblTotal, totalStock };
  }, [items, usedRows, returnRows, orderRows, orderTblRows]);

  return (
    <>
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <PastelStatCard tone="sky"   label="Total Stock"     value={totalStock}     suffix="units" onClick={() => setOpen("total")} />
        <PastelStatCard tone="pink"  label="Available Stock" value={availableStock} suffix="units" onClick={() => setOpen("available")} />
        <PastelStatCard tone="green" label="Used Stock"      value={usedTotal}      suffix="units" onClick={() => setOpen("used")} />
        <PastelStatCard tone="red"   label="Order Stock"     value={orderTblTotal}  suffix="units" onClick={() => setOpen("order")} />
      </section>


      <ItemsListDialog
        open={open !== null}
        onClose={() => setOpen(null)}
        title={
          open === "total" ? `Total Stock — ${ayLabel}` :
          open === "available" ? `Available Stock — ${ayLabel}` :
          open === "used" ? `Used Stock — ${ayLabel}` :
          open === "order" ? `Order Stock — ${ayLabel}` : ""
        }
        rows={
          open === "total"
            ? [
                ...availableItems.map((i: any) => ({ name: i.name, category: i.category, unit: i.unit ?? null, qty: i.quantity })),
                ...usedAgg.map((r) => ({ name: `${r.name} (used)`, category: r.category, unit: (r as any).unit ?? null, qty: r.qty })),
              ]
            : open === "available" ? availableItems.map((i: any) => ({ name: i.name, category: i.category, unit: i.unit ?? null, qty: i.quantity })) :
          open === "used" ? usedAgg.map((r) => ({ name: r.name, category: r.category, unit: (r as any).unit ?? null, qty: r.qty })) :
          open === "order" ? orderTblAgg : []
        }
      />
    </>
  );
}

function aggregateByItem(rows: any[]) {
  const m = new Map<string, { name: string; category: string | null; unit: string | null; qty: number }>();
  for (const r of rows) {
    const key = r.item_id ?? r.items?.name ?? "—";
    const name = r.items?.name ?? "—";
    const category = r.items?.category ?? null;
    const unit = r.items?.unit ?? null;
    const cur = m.get(key);
    if (cur) cur.qty += r.quantity ?? 0;
    else m.set(key, { name, category, unit, qty: r.quantity ?? 0 });
  }
  return Array.from(m.values()).sort((a, b) => b.qty - a.qty);
}

// ============================================================
// SECTION 2 — Daily section (date range + Today Used / Today Ordered)
// ============================================================
function DailySection({ from, to, appliedFrom, appliedTo, setFrom, setTo, apply }: {
  from: string; to: string; appliedFrom: string; appliedTo: string;
  setFrom: (v: string) => void; setTo: (v: string) => void; apply: () => void;
}) {
  const [open, setOpen] = useState<null | "used" | "order">(null);
  const { current: org } = useOrg();
  const fromIso = new Date(appliedFrom + "T00:00:00").toISOString();
  const toIso = new Date(appliedTo + "T23:59:59").toISOString();

  const { data: used = [] } = useQuery({
    queryKey: ["daily-used", org, fromIso, toIso],
    queryFn: async () => {
      const { data, error } = await (supabase.from("transactions")
        .select("id,quantity,created_at,person_name,items(name,category)").eq("org", org) as any)
        .gte("created_at", fromIso).lte("created_at", toIso).order("created_at", { ascending: false });
      if (error) throw error; return data as any[];
    },
  });

  const { data: orders = [] } = useQuery({
    queryKey: ["daily-orders", org, fromIso, toIso],
    queryFn: async () => {
      const { data, error } = await (supabase.from("purchases")
        .select("id,quantity,created_at,supplier,items(name,category)").eq("org", org) as any)
        .gte("created_at", fromIso).lte("created_at", toIso).order("created_at", { ascending: false });
      if (error) throw error; return data as any[];
    },
  });

  const usedTotal = used.reduce((s, r) => s + (r.quantity ?? 0), 0);
  const orderTotal = orders.reduce((s, r) => s + (r.quantity ?? 0), 0);
  const sameDay = appliedFrom === appliedTo;
  const usedLabel = sameDay && appliedFrom === todayIso() ? "Today Used" : "Used in range";
  const orderLabel = sameDay && appliedFrom === todayIso() ? "Today Ordered" : "Ordered in range";

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-end gap-3 rounded-xl border bg-card p-4 shadow-sm">
        <label className="block">
          <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">From</span>
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="mt-1 block rounded-lg border bg-background px-3 py-1.5 text-sm" />
        </label>
        <div className="pb-1.5 text-sm text-muted-foreground">To</div>
        <label className="block">
          <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">To</span>
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="mt-1 block rounded-lg border bg-background px-3 py-1.5 text-sm" />
        </label>
        <button onClick={apply} className="rounded-lg bg-primary px-5 py-1.5 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90">Show</button>
        <div className="ml-auto text-xs text-muted-foreground">
          Showing {appliedFrom}{!sameDay ? ` → ${appliedTo}` : ""}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <StatCard icon={ClipboardCheck} tone="accent"  label={usedLabel}  value={usedTotal}  suffix=" units" onClick={() => setOpen("used")} />
        <StatCard icon={ShoppingCart}   tone="warning" label={orderLabel} value={orderTotal} suffix=" units" onClick={() => setOpen("order")} />
      </div>

      <Dialog open={open !== null} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent className="max-w-3xl max-h-[80vh] overflow-y-auto">
          <DialogHeader><DialogTitle>{open === "used" ? usedLabel : orderLabel} — {appliedFrom}{!sameDay ? ` → ${appliedTo}` : ""}</DialogTitle></DialogHeader>
          <SimpleTable
            columns={open === "used"
              ? ["Sr.No","Item","Category","Person","Qty","When"]
              : ["Sr.No","Item","Category","Supplier","Qty","When"]}
            rows={(open === "used" ? used : orders).map((r: any, idx: number) => [
              idx + 1,
              r.items?.name ?? "—",
              r.items?.category ?? "—",
              open === "used" ? (r.person_name ?? "—") : (r.supplier ?? "—"),
              r.quantity,
              new Date(r.created_at).toLocaleString(),
            ])}
            totalCol={4}
          />
        </DialogContent>
      </Dialog>
    </section>
  );
}

// ============================================================
// SECTION 3 — Different items (categories) + Low Stock + Pending Requests
// ============================================================
function ItemsLowPendingSection() {
  const { current: org, meta } = useOrg();
  const [open, setOpen] = useState<null | "items" | "low" | "pending">(null);

  const { data: items = [] } = useQuery({
    queryKey: ["is3-items", org],
    queryFn: async () => {
      const { data, error } = await supabase.from("items").select("id,name,category,quantity,min_quantity").eq("org", org).order("name");
      if (error) throw error; return data as any[];
    },
  });
  const { data: pending = [] } = useQuery({
    queryKey: ["is3-pending", org],
    queryFn: async () => {
      const { data, error } = await (supabase.from("material_requests")
        .select("id,person_name,quantity,item_name_freeform,items(name)").eq("org", org) as any).eq("status","pending").order("created_at", { ascending: false });
      if (error) throw error; return data as any[];
    },
  });

  const totalItems = items.length;
  const low = items.filter((i: any) => i.quantity <= i.min_quantity);
  const totalQty = items.reduce((s, i: any) => s + (i.quantity ?? 0), 0);
  const grouped = useMemo(() => {
    const g = new Map<string, any[]>();
    for (const i of items) {
      const c = i.category ?? "Uncategorized";
      if (!g.has(c)) g.set(c, []);
      g.get(c)!.push(i);
    }
    return Array.from(g.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [items]);

  return (
    <>
      <section className="grid gap-4 lg:grid-cols-3">
        <StatCard icon={Package}        tone="primary" label="Different Items"  value={totalItems} suffix=" types" onClick={() => setOpen("items")} />
        <StatCard icon={AlertTriangle}  tone="warning" label="Low Stock"        value={low.length} suffix=" items" onClick={() => setOpen("low")} />
        <StatCard icon={Inbox}          tone="accent"  label="Pending Requests" value={pending.length} suffix=" open" onClick={() => setOpen("pending")} />
      </section>

      <Dialog open={open !== null} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent className="max-w-3xl max-h-[80vh] overflow-y-auto">
          <DialogHeader><DialogTitle>
            {open === "items" ? "Different items by category" : open === "low" ? "Low stock items" : "Pending requests"}
          </DialogTitle></DialogHeader>

          {open === "items" && (
            <div className="space-y-4">
              {grouped.map(([cat, list]) => (
                <div key={cat} className="rounded-md border">
                  <div className="flex items-center justify-between border-b bg-muted/40 px-3 py-2 text-sm font-medium">
                    <span>{cat}</span>
                    <span className="text-xs text-muted-foreground">{list.length} items</span>
                  </div>
                  <SimpleTable
                    columns={["Sr.No","Item","Quantity"]}
                    rows={list.map((i: any, idx: number) => [idx + 1, i.name, i.quantity])}
                    totalCol={2}
                  />
                </div>
              ))}
              <div className="rounded-md border bg-primary/5 px-3 py-2 text-right text-sm font-semibold">
                Grand total: {totalQty} units
              </div>
            </div>
          )}

          {open === "low" && (
            <SimpleTable
              columns={["Sr.No","Item","Category","Quantity","Min"]}
              rows={low.map((i: any, idx: number) => [idx + 1, i.name, i.category ?? "—", i.quantity, i.min_quantity])}
              totalCol={3}
            />
          )}

          {open === "pending" && (
            <SimpleTable
              columns={["Sr.No","Person","Material","Quantity"]}
              rows={pending.map((r: any, idx: number) => [idx + 1, r.person_name, r.items?.name ?? r.item_name_freeform ?? "—", r.quantity])}
              totalCol={3}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

// ============================================================
// SECTION 4 — Daily Report from audit log
// ============================================================
const ACTION_LABEL: Record<string, string> = {
  issue_material: "Issued Material",
  return_material: "Returned Material",
  create_item: "Added New Item",
  update_item: "Edited Item",
  delete_item: "Deleted Item",
  add_stock: "Added Stock",
  update_stock: "Edited Stock",
  delete_stock: "Deleted Stock",
  create_purchase: "Added Purchase",
  update_purchase: "Edited Purchase",
  delete_purchase: "Deleted Purchase",
  upload_bill: "Uploaded Bill",
  replace_bill: "Replaced Bill",
  delete_bill: "Deleted Bill",
  update_category: "Edited Category",
  delete_category: "Deleted Category",
  update_unit: "Edited Unit",
  delete_unit: "Deleted Unit",
  update_supplier: "Updated Supplier",
  create_supplier: "Added Supplier",
  delete_supplier: "Deleted Supplier",
  fulfill_request: "Fulfilled Request",
  create_request: "Created Request",
  reject_request: "Rejected Request",
  print_report: "Printed Report",
  create_order: "Created Order",
  delete_order: "Deleted Order",
  receive_order: "Received Order",
  create_user: "Created User",
  delete_user: "Deleted User",
  set_role: "Changed Role",
};

function actionLabel(a: any): string {
  if (ACTION_LABEL[a.action]) return ACTION_LABEL[a.action];
  // Fallback: humanize snake_case
  return String(a.action || "—").replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

function moduleFor(a: any): string {
  const act = String(a.action || "");
  if (act.includes("bill") || act.includes("purchase") || act.includes("supplier")) return "Purchase";
  if (act.includes("request") || act === "fulfill_request") return "Requests";
  if (act === "issue_material" || act === "return_material") return "Issue";
  if (act.includes("stock")) return "Stock";
  if (act.includes("item")) return "Stock";
  if (act.includes("category")) return "Categories";
  if (act.includes("unit")) return "Units";
  if (act === "print_report" || act === "export_pdf" || act === "export_excel" || act === "export_csv") return "Reports";
  if (act.includes("user") || act === "set_role") return "Users";
  if (act.includes("order")) return "Orders";
  return "System";
}

function itemNameFor(a: any): string {
  const d = a.details || {};
  return d.item_name ?? d.name ?? d.email ?? d.supplier ?? a.target ?? "—";
}

function describeAudit(a: any) {
  const d = a.details || {};
  const unit = d.unit ? ` ${d.unit}` : "";
  const name = d.item_name ?? d.name ?? "";
  if (a.action === "issue_material") return `Issued ${d.qty ?? "?"}${unit} ${name || "item"}`.trim();
  if (a.action === "create_item") return `Added item ${name || "—"} (qty ${d.quantity ?? 0}${unit})`;
  if (a.action === "update_item") return `Updated ${name || "—"}`;
  if (a.action === "delete_item") return `Deleted ${name || a.target || "—"}`;
  if (a.action === "fulfill_request") return `Fulfilled request for ${d.person_name ?? "—"}`;
  if (a.action === "create_user") return `Created user ${d.email ?? ""}${d.role ? ` (${d.role})` : ""}`;
  if (a.action === "delete_user") return `Deleted user ${d.email ?? a.target}`;
  if (a.action === "set_role") return `${d.enable ? "Granted" : "Removed"} ${d.role} role for ${d.email ?? a.target}`;
  if (a.action === "login") return "Signed in";
  return ACTION_LABEL[a.action] ?? a.action;
}


const SKIP_ACTIONS = new Set([
  "login",
  "logout",
  "export_pdf",
  "export_excel",
  "export_csv",
  "create_category",
  "create_unit",
]);

function DailyReportSection() {
  const [from, setFrom] = useState<string>(todayIso());
  const [to, setTo] = useState<string>(todayIso());
  const [applied, setApplied] = useState<{ from: string; to: string } | null>(null);

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-end gap-3 rounded-xl border bg-card p-4 shadow-sm">
        <div className="text-sm font-medium">Daily Report</div>
        <label className="block">
          <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">From</span>
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="mt-1 block rounded-lg border bg-background px-3 py-1.5 text-sm" />
        </label>
        <div className="pb-1.5 text-sm text-muted-foreground">To</div>
        <label className="block">
          <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">To</span>
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="mt-1 block rounded-lg border bg-background px-3 py-1.5 text-sm" />
        </label>
        <button
          onClick={() => setApplied({ from, to })}
          className="inline-flex items-center gap-2 rounded-lg bg-primary px-5 py-1.5 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90">
          <FileText className="h-4 w-4" /> Show Daily Report
        </button>
      </div>

      {applied && <DailyReportDialog range={applied} onClose={() => setApplied(null)} />}
    </section>
  );
}

function DailyReportDialog({ range, onClose }: { range: { from: string; to: string }; onClose: () => void }) {
  const { current: org } = useOrg();
  // Build inclusive local-day range as a half-open interval [fromStart, toEndExclusive)
  // so timezone offsets can't accidentally drop earlier days.
  const [fy, fm, fd] = range.from.split("-").map((n) => parseInt(n, 10));
  const [ty, tm, td] = range.to.split("-").map((n) => parseInt(n, 10));
  const fromIso = new Date(fy, (fm || 1) - 1, fd || 1, 0, 0, 0, 0).toISOString();
  // Exclusive upper bound = start of the day AFTER `to`
  const toEndExclusiveIso = new Date(ty, (tm || 1) - 1, (td || 1) + 1, 0, 0, 0, 0).toISOString();
  const [userFilter, setUserFilter] = useState<string>("all");
  const { data: rows = [], isLoading } = useQuery({
    queryKey: ["daily-report", org, fromIso, toEndExclusiveIso],
    queryFn: async () => {
      // Include rows where org matches OR org is null (legacy audit rows without an org tag).
      const { data, error } = await (supabase.from("audit_log")
        .select("id,action,target,details,user_email,created_at,org") as any)
        .or(`org.eq.${org},org.is.null`)
        .gte("created_at", fromIso).lt("created_at", toEndExclusiveIso)
        .order("created_at", { ascending: true }).limit(5000);
      if (error) throw error; return data as any[];
    },
  });


  // Fill missing item_name in details by looking up UUIDs in the items table
  // (older audit rows only stored details.item_id, causing "× <uuid>" text).
  const missingIds = useMemo(() => {
    const ids = new Set<string>();
    for (const r of rows) {
      const d = r.details || {};
      if (!d.item_name && d.item_id) ids.add(d.item_id);
    }
    return Array.from(ids);
  }, [rows]);
  const { data: itemLookup } = useQuery<Map<string, { name: string; unit: string | null }>>({
    queryKey: ["daily-report-items", org, missingIds.join(",")],
    enabled: missingIds.length > 0,
    queryFn: async () => {
      const { data } = await (supabase as any).from("items").select("id,name,unit").in("id", missingIds);
      return new Map<string, { name: string; unit: string | null }>((data || []).map((i: any) => [i.id, { name: i.name, unit: i.unit }]));
    },
  });

  const enriched = useMemo(() => rows.map((r) => {
    const d = { ...(r.details || {}) };
    if (!d.item_name && d.item_id && itemLookup?.get(d.item_id)) {
      const found = itemLookup.get(d.item_id)!;
      d.item_name = found.name;
      if (!d.unit) d.unit = found.unit;
    }
    return { ...r, details: d };
  }), [rows, itemLookup]);

  // Look up display names for the emails that appear in the log
  const emails = useMemo(() => Array.from(new Set(rows.map((r) => r.user_email).filter(Boolean))), [rows]);
  const { data: nameLookup } = useQuery<Map<string, string>>({
    queryKey: ["daily-report-users", emails.join(",")],
    enabled: emails.length > 0,
    queryFn: async () => {
      const { data } = await (supabase as any).from("profiles").select("email,full_name").in("email", emails);
      return new Map<string, string>((data || []).map((p: any) => [p.email, p.full_name || p.email]));
    },
  });
  const nameFor = (email: string | null | undefined) => (email ? nameLookup?.get(email) || email : "—");

  const userOptions = useMemo(() => {
    const s = new Set<string>();
    for (const r of enriched) if (r.user_email) s.add(r.user_email);
    return Array.from(s).sort();
  }, [enriched]);

  const filtered = useMemo(
    () => userFilter === "all" ? enriched : enriched.filter((r) => r.user_email === userFilter),
    [enriched, userFilter],
  ).filter((r) => !SKIP_ACTIONS.has(r.action));

  async function printPdf() {
    const headers = ["S.No", "Date & Time", "User", "Item", "Action"];
    const body = filtered.map((a, i) => [
      i + 1,
      new Date(a.created_at).toLocaleString(),
      nameFor(a.user_email),
      itemNameFor(a),
      actionLabel(a),
    ] as (string | number)[]);
    const who = userFilter === "all" ? "All Users" : nameFor(userFilter);
    await downloadPdf(`activity-log-${range.from}_${range.to}.pdf`, `Activity Log — ${who} — ${range.from} to ${range.to}`, headers, body);
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="w-[95vw] max-w-4xl max-h-[85vh] overflow-y-auto p-4 sm:p-6">
        <DialogHeader>
          <DialogTitle className="text-base sm:text-lg">
            Activity Log — {userFilter === "all" ? "All Users" : nameFor(userFilter)}
            <span className="block text-xs font-normal text-muted-foreground sm:inline sm:ml-2">
              {range.from} to {range.to}
            </span>
          </DialogTitle>
        </DialogHeader>
        <div className="flex flex-wrap items-center gap-2 border-b pb-3">
          <label className="flex flex-1 items-center gap-2 text-sm min-w-0">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground whitespace-nowrap">User</span>
            <select value={userFilter} onChange={(e) => setUserFilter(e.target.value)} className="min-w-0 flex-1 rounded-lg border bg-background px-2.5 py-1.5 text-xs sm:text-sm">
              <option value="all">All Users</option>
              {userOptions.map((u) => <option key={u} value={u}>{nameFor(u)}</option>)}
            </select>
          </label>
          <button onClick={printPdf} className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs sm:text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90">
            <FileText className="h-4 w-4" /> Print PDF
          </button>
        </div>
        {isLoading ? (
          <p className="py-10 text-center text-sm text-muted-foreground">Loading…</p>
        ) : filtered.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted-foreground">No activity in this range.</p>
        ) : (
          <div className="-mx-4 sm:-mx-6 overflow-x-auto">
            <table className="w-full text-xs sm:text-sm">
              <thead className="bg-muted/50 text-left text-[10px] sm:text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-2 py-2 sm:px-3 w-10">#</th>
                  <th className="px-2 py-2 sm:px-3">Date / Time</th>
                  <th className="px-2 py-2 sm:px-3">User</th>
                  <th className="px-2 py-2 sm:px-3">Item</th>
                  <th className="px-2 py-2 sm:px-3">Action</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((a, idx) => (
                  <tr key={a.id} className="border-t align-top">
                    <td className="px-2 py-1.5 sm:px-3 sm:py-2 text-muted-foreground">{idx + 1}</td>
                    <td className="px-2 py-1.5 sm:px-3 sm:py-2 text-muted-foreground whitespace-nowrap">{new Date(a.created_at).toLocaleString()}</td>
                    <td className="px-2 py-1.5 sm:px-3 sm:py-2">{nameFor(a.user_email)}</td>
                    <td className="px-2 py-1.5 sm:px-3 sm:py-2">{itemNameFor(a)}</td>
                    <td className="px-2 py-1.5 sm:px-3 sm:py-2 font-medium">{actionLabel(a)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

// ============================================================
// SECTION 5 — Charts (lazy-loaded with recharts)
// ============================================================

// ============================================================
// Shared UI
// ============================================================
function StatCard({ icon: Icon, label, value, suffix, tone, onClick }: any) {
  const tones: Record<string, string> = {
    primary: "bg-primary/10 text-primary",
    success: "bg-success/10 text-success",
    accent: "bg-accent text-accent-foreground",
    warning: "bg-warning/10 text-warning-foreground",
  };
  return (
    <button onClick={onClick} className="text-left rounded-xl border bg-card p-5 transition-all shadow-sm hover:shadow-md hover:border-primary/30 cursor-pointer">
      <div className={`inline-flex h-9 w-9 items-center justify-center rounded-lg ${tones[tone]}`}><Icon className="h-5 w-5" /></div>
      <div className="mt-3 text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className="mt-1 font-display text-2xl font-bold tracking-tight">
        {typeof value === "number" ? value.toLocaleString() : value}
        <span className="ml-1 text-sm font-normal text-muted-foreground">{suffix}</span>
      </div>
    </button>
  );
}

function SimpleTable({ columns, rows, totalCol }: { columns: string[]; rows: (string | number)[][]; totalCol?: number }) {
  const total = totalCol != null ? rows.reduce((s, r) => s + Number(r[totalCol] ?? 0), 0) : null;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="border-b text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          <tr>{columns.map((c) => <th key={c} className="px-3 py-2.5 font-medium">{c}</th>)}</tr>
        </thead>
        <tbody>
          {rows.length === 0 && <tr><td colSpan={columns.length} className="px-3 py-10 text-center text-sm text-muted-foreground">No records found.</td></tr>}
          {rows.map((r, i) => (
            <tr key={i} className="border-b last:border-0">{r.map((v, j) => <td key={j} className="px-3 py-2.5">{v}</td>)}</tr>
          ))}
        </tbody>
        {total !== null && rows.length > 0 && (
          <tfoot className="border-t bg-muted/30 font-semibold">
            <tr>
              {columns.map((_, j) => (
                <td key={j} className="px-3 py-2.5">
                  {j === 0 ? "" : j === totalCol! - 1 ? "Total" : j === totalCol ? total : ""}
                </td>
              ))}
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}

function ItemsListDialog({ open, onClose, title, rows }: {
  open: boolean; onClose: () => void; title: string;
  rows: { name: string; category: string | null; unit?: string | null; qty: number }[];
}) {
  const total = rows.reduce((s, r) => s + (r.qty ?? 0), 0);
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-3xl max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center justify-between gap-2">
            <span>{title}</span>
            <button onClick={onClose} className="rounded-lg p-1 text-muted-foreground hover:bg-accent"><X className="h-4 w-4" /></button>
          </DialogTitle>
        </DialogHeader>
        <SimpleTable
          columns={["Sr.No","Item","Category","Quantity","Unit"]}
          rows={rows.map((r, idx) => [idx + 1, r.name, r.category ?? "—", r.qty, r.unit ?? "—"])}
        />
        <div className="rounded-lg bg-primary/5 px-3 py-2 text-right text-sm font-semibold">
          Total: {total.toLocaleString()} units · {rows.length} items
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ============================================================
// Pastel colored stat card (matches screenshot Row 1 pastel tiles)
// ============================================================
function PastelStatCard({ tone, label, value, suffix, onClick }: {
  tone: "sky" | "pink" | "green" | "red";
  label: string; value: number | null; suffix?: string; onClick?: () => void;
}) {
  const tones: Record<string, string> = {
    sky:   "bg-sky-50 border-sky-200/60 hover:border-sky-300",
    pink:  "bg-pink-50 border-pink-200/60 hover:border-pink-300",
    green: "bg-emerald-50 border-emerald-200/60 hover:border-emerald-300",
    red:   "bg-red-50 border-red-200/60 hover:border-red-300",
  };
  const textTones: Record<string, string> = {
    sky:   "text-sky-700",
    pink:  "text-pink-700",
    green: "text-emerald-700",
    red:   "text-red-700",
  };
  const Comp: any = onClick ? "button" : "div";
  return (
    <Comp
      onClick={onClick}
      className={`text-left rounded-xl border p-5 transition-all shadow-sm ${onClick ? "cursor-pointer hover:shadow-md" : ""} ${tones[tone]}`}
    >
      <div className={`text-2xl font-bold tracking-tight ${textTones[tone]}`}>
        {value === null ? <span className="opacity-40">—</span> : value.toLocaleString()}
        {value !== null && suffix && <span className="ml-1 text-xs font-normal opacity-60">{suffix}</span>}
      </div>
      <div className={`mt-1.5 text-sm font-medium ${textTones[tone]}`}>{label}</div>
    </Comp>
  );
}


// ============================================================
// Circular-icon summary cards (Row 2 right side of screenshot)
// ============================================================
function DailyIconCards({ appliedFrom, appliedTo }: { appliedFrom: string; appliedTo: string }) {
  const { current: org, meta } = useOrg();
  const fromIso = new Date(appliedFrom + "T00:00:00").toISOString();
  const toIso = new Date(appliedTo + "T23:59:59").toISOString();
  const [open, setOpen] = useState<null | "used" | "order" | "items" | "low">(null);

  const { data: used = [] } = useQuery({
    queryKey: ["icon-used", org, fromIso, toIso],
    queryFn: async () => {
      const { data, error } = await (supabase.from("transactions")
        .select("quantity,item_id,items(name,category,unit)").eq("org", org) as any)
        .gte("created_at", fromIso).lte("created_at", toIso);
      if (error) throw error; return data as any[];
    },
  });
  const { data: orders = [] } = useQuery({
    queryKey: ["icon-orders", org, fromIso, toIso],
    queryFn: async () => {
      const { data, error } = await (supabase.from("purchases")
        .select("quantity,purchase_price,item_id,unit,items(name,category,unit)").eq("org", org) as any)
        .gte("created_at", fromIso).lte("created_at", toIso);
      if (error) throw error; return data as any[];
    },
  });
  const { data: returns = [] } = useQuery({
    queryKey: ["icon-returns", org, fromIso, toIso],
    queryFn: async () => {
      const { data, error } = await (supabase.from("returns")
        .select("quantity,item_id,items(name,category,unit)").eq("org", org) as any)
        .gte("created_at", fromIso).lte("created_at", toIso);
      if (error) return [] as any[];
      return data as any[];
    },
  });
  const { data: items = [] } = useQuery({
    queryKey: ["icon-items-full", org],
    queryFn: async () => {
      const { data, error } = await (supabase.from("items")
        .select("id,name,category,quantity,unit").eq("org", org) as any).order("name");
      if (error) throw error; return data as any[];
    },
  });

  const returnsTotal = returns.reduce((s, r) => s + (r.quantity ?? 0), 0);
  const usedTotal = Math.max(0, used.reduce((s, r) => s + (r.quantity ?? 0), 0) - returnsTotal);
  const orderTotal = orders.reduce((s, r) => s + (r.quantity ?? 0), 0);
  const totalItems = items.length;
  const lowItems = items.filter((i: any) => (i.quantity ?? 0) <= (i.min_quantity ?? 0)).length;

  const lowItemsByCategory = useMemo(() => {
    const g = new Map<string, any[]>();
    for (const i of items) {
      if ((i.quantity ?? 0) > (i.min_quantity ?? 0)) continue;
      const c = i.category ?? "Uncategorized";
      if (!g.has(c)) g.set(c, []);
      g.get(c)!.push(i);
    }
    return Array.from(g.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [items]);

  const usedAgg = useMemo(() => {
    const m = new Map<string, { name: string; category: string; unit: string | null; qty: number }>();
    for (const r of used) {
      const key = r.item_id ?? r.items?.name ?? "—";
      const name = r.items?.name ?? "—";
      const category = r.items?.category ?? "—";
      const unit = r.items?.unit ?? null;
      const cur = m.get(key);
      if (cur) cur.qty += r.quantity ?? 0;
      else m.set(key, { name, category, unit, qty: r.quantity ?? 0 });
    }
    for (const r of returns) {
      const key = r.item_id ?? r.items?.name ?? "—";
      const cur = m.get(key);
      if (cur) cur.qty = Math.max(0, cur.qty - (r.quantity ?? 0));
    }
    return Array.from(m.values()).filter((v) => v.qty > 0).sort((a, b) => b.qty - a.qty);
  }, [used, returns]);


  const orderAgg = useMemo(() => {
    const m = new Map<string, { name: string; category: string; unit: string | null; qty: number; value: number; priced: number }>();
    for (const r of orders) {
      const key = r.item_id ?? r.items?.name ?? "—";
      const name = r.items?.name ?? "—";
      const category = r.items?.category ?? "—";
      const unit = r.unit ?? r.items?.unit ?? null;
      const qty = r.quantity ?? 0;
      const price = r.purchase_price != null ? Number(r.purchase_price) : null;
      const value = price != null ? price * qty : 0;
      const cur = m.get(key);
      if (cur) { cur.qty += qty; cur.value += value; if (price != null) cur.priced += qty; }
      else m.set(key, { name, category, unit, qty, value, priced: price != null ? qty : 0 });
    }
    return Array.from(m.values()).sort((a, b) => b.qty - a.qty);
  }, [orders]);

  const itemsByCategory = useMemo(() => {
    const g = new Map<string, any[]>();
    for (const i of items) {
      const c = i.category ?? "Uncategorized";
      if (!g.has(c)) g.set(c, []);
      g.get(c)!.push(i);
    }
    return Array.from(g.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [items]);

  const sameDay = appliedFrom === appliedTo;
  const rangeLabel = sameDay ? appliedFrom : `${appliedFrom} → ${appliedTo}`;
  const orderGrandValue = orderAgg.reduce((s, r) => s + r.value, 0);
  const orderGrandQty = orderAgg.reduce((s, r) => s + r.qty, 0);
  const usedGrandQty = usedAgg.reduce((s, r) => s + r.qty, 0);

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <IconStatCard
          iconBg="bg-emerald-500"
          icon={<PackageCheck className="h-6 w-6 text-white" />}
          value={usedTotal}
          label="Today Used"
          onClick={() => setOpen("used")}
        />
        <IconStatCard
          iconBg="bg-orange-500"
          icon={<ShoppingCart className="h-6 w-6 text-white" />}
          value={orderTotal}
          label="Todays Order"
          onClick={() => setOpen("order")}
        />
        <IconStatCard
          iconBg="bg-teal-500"
          icon={<Package className="h-6 w-6 text-white" />}
          value={totalItems}
          label="Different Items"
          onClick={() => setOpen("items")}
        />
        <IconStatCard
          iconBg="bg-red-500"
          icon={<AlertTriangle className="h-6 w-6 text-white" />}
          value={lowItems}
          label="Low Stock"
          onClick={() => setOpen("low")}
        />
      </div>

      <Dialog open={open === "used"} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent className="max-w-3xl max-h-[80vh] overflow-y-auto">
          <DialogHeader><DialogTitle>Today Used — {rangeLabel}</DialogTitle></DialogHeader>
          <SimpleTable
            columns={["Sr.No", "Item", "Category", "Quantity", "Unit"]}
            rows={usedAgg.map((r, i) => [i + 1, r.name, r.category, r.qty, r.unit ?? "—"])}
          />
          <div className="rounded-md border bg-primary/5 px-3 py-2 text-right text-sm font-semibold">
            Total: {usedGrandQty.toLocaleString()} units · {usedAgg.length} items
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={open === "order"} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent className="max-w-4xl max-h-[80vh] overflow-y-auto">
          <DialogHeader><DialogTitle>Todays Order — {rangeLabel}</DialogTitle></DialogHeader>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-left text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-3 py-2">Sr.No</th>
                  <th className="px-3 py-2">Item</th>
                  <th className="px-3 py-2">Category</th>
                  <th className="px-3 py-2 text-right">Quantity</th>
                  <th className="px-3 py-2">Unit</th>
                </tr>
              </thead>
              <tbody>
                {orderAgg.length === 0 && (
                  <tr><td colSpan={5} className="px-3 py-8 text-center text-muted-foreground">No orders.</td></tr>
                )}
                {orderAgg.map((r, i) => (
                  <tr key={i} className="border-t">
                    <td className="px-3 py-2">{i + 1}</td>
                    <td className="px-3 py-2">{r.name}</td>
                    <td className="px-3 py-2">{r.category}</td>
                    <td className="px-3 py-2 text-right">{r.qty}</td>
                    <td className="px-3 py-2">{r.unit ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
              {orderAgg.length > 0 && (
                <tfoot className="bg-muted/30 font-semibold">
                  <tr className="border-t">
                    <td className="px-3 py-2" colSpan={3}>Total</td>
                    <td className="px-3 py-2 text-right">{orderGrandQty.toLocaleString()}</td>
                    <td className="px-3 py-2"></td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={open === "items"} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto">
          <DialogHeader><DialogTitle>Different Items by Category</DialogTitle></DialogHeader>
          <DifferentItemsByCategory groups={itemsByCategory} />
        </DialogContent>
      </Dialog>

      <Dialog open={open === "low"} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto">
          <DialogHeader><DialogTitle>Low Stock Items — {rangeLabel}</DialogTitle></DialogHeader>
          {lowItemsByCategory.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted-foreground">All items are sufficiently stocked.</p>
          ) : (
            <div className="space-y-3">
              {lowItemsByCategory.map(([cat, list]) => (
                <div key={cat} className="rounded-md border border-red-100/50 bg-red-50/40">
                  <div className="flex items-center justify-between border-b border-red-100/50 px-3 py-2">
                    <span className="text-xs font-semibold uppercase tracking-wide text-red-700">{cat}</span>
                    <span className="text-xs text-red-600">{list.length} item{list.length !== 1 ? "s" : ""}</span>
                  </div>
                  <SimpleTable
                    columns={["Item", "Available", "Minimum"]}
                    rows={list.map((i: any) => [i.name, `${i.quantity ?? 0} ${i.unit || "units"}`, `${i.min_quantity ?? 0} ${i.unit || "units"}`])}
                  />
                </div>
              ))}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

function DifferentItemsByCategory({ groups }: { groups: [string, any[]][] }) {
  const [openCat, setOpenCat] = useState<string | null>(null);
  const grandQty = groups.reduce(
    (s, [, list]) => s + list.reduce((a, i: any) => a + (i.quantity ?? 0), 0),
    0,
  );
  const grandTypes = groups.reduce((s, [, list]) => s + list.length, 0);

  return (
    <div className="space-y-3">
      {groups.length === 0 && (
        <p className="py-8 text-center text-sm text-muted-foreground">No items yet.</p>
      )}
      {groups.map(([cat, list]) => {
        const catQty = list.reduce((s, i: any) => s + (i.quantity ?? 0), 0);
        const isOpen = openCat === cat;
        return (
          <div key={cat} className="rounded-md border">
            <button
              onClick={() => setOpenCat(isOpen ? null : cat)}
              className="flex w-full items-center justify-between gap-2 border-b bg-muted/40 px-3 py-2 text-left text-sm font-medium hover:bg-muted/60"
            >
              <span>{cat}</span>
              <span className="text-xs text-muted-foreground">
                {list.length} types · {catQty} units · {isOpen ? "▲" : "▼"}
              </span>
            </button>
            {isOpen && (
              <SimpleTable
                columns={["Sr.No", "Item", "Quantity"]}
                rows={list.map((i: any, idx: number) => [idx + 1, i.name, i.quantity ?? 0])}
                totalCol={2}
              />
            )}
          </div>
        );
      })}
      <div className="rounded-md border bg-primary/5 px-3 py-2 text-right text-sm font-semibold">
        Grand total: {grandTypes} types · {grandQty.toLocaleString()} units
      </div>
    </div>
  );
}

function IconStatCard({ iconBg, icon, value, label, onClick }: {
  iconBg: string; icon: React.ReactNode; value: number; label: string; onClick?: () => void;
}) {
  const Comp: any = onClick ? "button" : "div";
  return (
    <Comp
      onClick={onClick}
      className={`flex items-center gap-4 rounded-xl border bg-card p-5 shadow-sm text-left w-full transition-all ${onClick ? "hover:shadow-md hover:border-primary/30 cursor-pointer" : ""}`}
    >
      <div className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl ${iconBg}`}>
        {icon}
      </div>
      <div>
        <div className="text-2xl font-bold tracking-tight text-foreground">{value.toLocaleString()}</div>
        <div className="text-sm text-muted-foreground">{label}</div>
      </div>
    </Comp>
  );
}

// ============================================================
// Low Stock Alerts card
// ============================================================
function LowStockAlertsCard() {
  const { current: org } = useOrg();
  const { data: items = [] } = useQuery({
    queryKey: ["low-stock-alerts", org],
    queryFn: async () => {
      const { data, error } = await (supabase.from("items")
        .select("id,name,quantity,min_quantity,unit").eq("org", org) as any).order("name");
      if (error) throw error; return data as any[];
    },
    refetchInterval: 300000,
  });

  const low = items.filter((i: any) => (i.quantity ?? 0) <= (i.min_quantity ?? 0));
  const [expanded, setExpanded] = useState(false);
  const showCount = expanded ? low.length : Math.min(low.length, 6);

  return (
    <section className="rounded-xl border bg-card p-5 shadow-sm">
      <div className="mb-4 flex items-center gap-2.5">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-red-100">
          <AlertTriangle className="h-4 w-4 text-red-600" />
        </div>
        <h2 className="font-display text-lg font-semibold">Low Stock Alerts</h2>
        {low.length > 0 && (
          <span className="inline-flex items-center rounded-full bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-700">
            {low.length}
          </span>
        )}
      </div>

      {low.length === 0 ? (
        <div className="rounded-xl border border-emerald-200/60 bg-emerald-50/50 px-4 py-6 text-center text-sm font-medium text-emerald-700">
          All items are sufficiently stocked.
        </div>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {low.slice(0, showCount).map((i: any) => {
              const unit = i.unit || "units";
              return (
                <div
                  key={i.id}
                  className="rounded-xl border border-red-200/60 bg-red-50/50 p-3.5 shadow-sm"
                >
                  <div className="flex items-center gap-1.5 font-semibold text-red-700">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    <span>{i.name}</span>
                  </div>
                  <div className="mt-1.5 space-y-0.5 text-xs text-red-600/80">
                    <div>Available: <span className="font-medium text-red-700">{i.quantity ?? 0} {unit}</span></div>
                    <div>Minimum: <span className="font-medium text-red-700">{i.min_quantity ?? 0} {unit}</span></div>
                  </div>
                </div>
              );
            })}
          </div>
          {low.length > 6 && (
            <button
              onClick={() => setExpanded(!expanded)}
              className="mt-3 inline-flex items-center gap-1 text-xs text-primary underline-offset-4 hover:text-primary"
            >
              {expanded ? (
                <>
                  <X className="h-3 w-3" /> Show Less
                </>
              ) : (
                <>
                  <Plus className="h-3 w-3" /> Show More ({low.length - 6} more)
                </>
              )}
            </button>
          )}
        </>
      )}
    </section>
  );
}

// ============================================================
// Low Stock by Category card
// ============================================================
function LowStockByCategoryCard() {
  const { current: org } = useOrg();
  const { data: items = [] } = useQuery({
    queryKey: ["low-stock-category", org],
    queryFn: async () => {
      const { data, error } = await supabase.from("items").select("id,name,category,quantity,min_quantity,unit").eq("org", org).order("name");
      if (error) throw error; return data as any[];
    },
  });

  const low = items.filter((i: any) => (i.quantity ?? 0) <= (i.min_quantity ?? 0));

  // Group low stock items by category
  const grouped = useMemo(() => {
    const g = new Map<string, any[]>();
    for (const i of low) {
      const c = i.category ?? "Uncategorized";
      if (!g.has(c)) g.set(c, []);
      g.get(c)!.push(i);
    }
    return Array.from(g.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [low]);

  if (grouped.length === 0) {
    return (
      <section className="rounded-xl border border-emerald-200/60 bg-emerald-50/50 p-5 shadow-sm">
        <div className="flex items-center gap-2.5 mb-4">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-100">
            <Package className="h-4 w-4 text-emerald-600" />
          </div>
          <h2 className="font-display text-lg font-semibold">Low Stock by Category</h2>
        </div>
        <div className="text-center text-sm text-emerald-700">
          No low stock items.
        </div>
      </section>
    );
  }

  return (
    <section className="rounded-xl border bg-card p-5 shadow-sm">
      <div className="mb-4 flex items-center gap-2.5">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-red-100">
          <AlertTriangle className="h-4 w-4 text-red-600" />
        </div>
        <h2 className="font-display text-lg font-semibold">Low Stock by Category</h2>
      </div>
      <div className="space-y-3">
        {grouped.map(([cat, list]) => {
          const catLowCount = list.length;
          return (
            <div key={cat} className="rounded-md border border-red-100/50 bg-red-50/40">
              <div className="flex items-center justify-between border-b border-red-100/50 px-3 py-2">
                <span className="text-xs font-semibold uppercase tracking-wide text-red-700">{cat}</span>
                <span className="text-xs text-red-600">{catLowCount} item{catLowCount !== 1 ? "s" : ""}</span>
              </div>
              <SimpleTable
                columns={["Item", "Available", "Minimum"]}
                rows={list.map((i: any) => [i.name, `${i.quantity ?? 0} ${i.unit || "units"}`, `${i.min_quantity ?? 0} ${i.unit || "units"}`])}
              />
            </div>
          );
        })}
      </div>
    </section>
  );
}

