import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useOrg } from "@/lib/department";
import { useMemo, useState } from "react";
import {
  Download,
  Printer,
  Package,
  ShoppingCart,
  FileText,
  FileSpreadsheet,
  Truck,
  ClipboardList,
  CalendarRange,
  AlertTriangle,
  ClipboardCheck,
  Users,
  Undo2,
} from "lucide-react";
import { downloadCsv, downloadXls, downloadPdf, printHtml, tableHtml } from "@/lib/exporters";
import { PageSkeleton } from "@/components/ui/page-skeleton";

export const Route = createFileRoute("/_authenticated/reports")({
  head: () => ({ meta: [{ title: "Reports — AEMS Stock" }] }),
  pendingComponent: PageSkeleton,
  component: ReportsPage,
});

type Mode = "daily" | "monthly" | "item" | "person";

function ReportsPage() {
  const { current: org, meta } = useOrg();
  const [mode, setMode] = useState<Mode>("daily");
  const [itemId, setItemId] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [userwiseUserId, setUserwiseUserId] = useState("");
  const [userwiseFrom, setUserwiseFrom] = useState("");
  const [userwiseTo, setUserwiseTo] = useState("");

  const { data: users = [] } = useQuery({
    queryKey: ["report-users", org],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id,full_name,email")
        .order("full_name");
      if (error) throw error;
      return (data || []) as { id: string; full_name: string | null; email: string }[];
    },
  });

  const { data: items = [] } = useQuery({
    queryKey: ["items", org],
    queryFn: async () => {
      const { data, error } = await supabase.from("items").select("id,name").eq("org", org).order("name");
      if (error) throw error;
      return data as any[];
    },
  });

  const { data: raw = [], isLoading } = useQuery({
    queryKey: ["txn-report", org],
    queryFn: async () => {
      const { data, error } = await (supabase
        .from("transactions")
        .select(
          "id,txn_number,person_name,department,quantity,purpose,created_at,issued_by,item_id,indent_number,items(name,unit)",
        )
        .eq("org", org) as any)
        .order("created_at", { ascending: false })
        .limit(5000);
      if (error) throw error;
      const ids = Array.from(new Set((data as any[]).map((d) => d.issued_by).filter(Boolean)));
      let pmap = new Map<string, any>();
      if (ids.length) {
        const { data: profs } = await supabase
          .from("profiles")
          .select("id,full_name,email")
          .in("id", ids);
        pmap = new Map((profs || []).map((p: any) => [p.id, p]));
      }
      return (data as any[]).map((d) => ({ ...d, profile: pmap.get(d.issued_by) }));
    },
  });

  const data = useMemo(
    () =>
      raw.filter((t) => {
        if (itemId && t.item_id !== itemId) return false;
        if (from && new Date(t.created_at) < new Date(from)) return false;
        if (to && new Date(t.created_at) > new Date(to + "T23:59:59")) return false;
        return true;
      }),
    [raw, itemId, from, to],
  );

  const rows = useMemo(() => {
    if (mode === "daily") return groupBy(data, (t) => new Date(t.created_at).toLocaleDateString());
    if (mode === "monthly")
      return groupBy(data, (t) =>
        new Date(t.created_at).toLocaleDateString(undefined, {
          month: "long",
          year: "numeric",
        } as any),
      );
    if (mode === "item") return groupBy(data, (t) => t.items?.name || "—");
    return groupBy(data, (t) => t.person_name);
  }, [data, mode]);

  function exportIssuingCsv() {
    const headers = [labelFor(mode), "Transactions", "Total quantity (by unit)"];
    downloadCsv(`report-${mode}.csv`, [headers, ...rows.map((r) => [r.key, r.count, formatUnitTotals(r.byUnit)])]);
  }

  async function fetchStockRows() {
    const { data, error } = await (supabase
      .from("items")
      .select("name,category,unit,supplier,quantity,min_quantity,updated_at")
      .eq("org", org) as any)
      .order("name");
    if (error) {
      alert(error.message);
      return null;
    }
    const headers = [
      "Item",
      "Category",
      "Unit",
      "Supplier",
      "Available",
      "Minimum",
      "Status",
      "Last updated",
    ];
    const out = (data || []).map((i: any) => [
      i.name,
      i.category || "",
      i.unit || "",
      i.supplier || "",
      i.quantity,
      i.min_quantity,
      i.quantity <= i.min_quantity ? "Low" : "OK",
      new Date(i.updated_at).toLocaleDateString(),
    ]);
    const totalAvail = (data || []).reduce((s: number, i: any) => s + (Number(i.quantity) || 0), 0);
    const totalMin = (data || []).reduce((s: number, i: any) => s + (Number(i.min_quantity) || 0), 0);
    out.push(["TOTAL", "", "", "", totalAvail, totalMin, "", ""]);
    return { headers, rows: out as (string | number)[][] };
  }

  async function fetchPurchaseRows() {
    const { data, error } = await (supabase
      .from("purchases")
      .select(
        "purchase_date,quantity,unit,supplier,purchase_price,bill_number,remarks,items(name,category)",
      )
      .eq("org", org) as any)
      .order("purchase_date", { ascending: false });
    if (error) {
      alert(error.message);
      return null;
    }
    const headers = [
      "Date",
      "Item",
      "Category",
      "Quantity",
      "Unit",
      "Supplier",
      "Price",
      "Bill #",
      "Remarks",
    ];
    const out = (data || []).map((p: any) => [
      p.purchase_date,
      p.items?.name || "",
      p.items?.category || "",
      p.quantity,
      p.unit || "",
      p.supplier || "",
      p.purchase_price ?? "",
      p.bill_number || "",
      p.remarks || "",
    ]);
    const totalQty = (data || []).reduce((s: number, p: any) => s + (Number(p.quantity) || 0), 0);
    const totalPrice = (data || []).reduce((s: number, p: any) => s + (Number(p.purchase_price) || 0), 0);
    out.push(["TOTAL", "", "", totalQty, "", "", totalPrice, "", ""]);
    return { headers, rows: out as (string | number)[][] };
  }

  async function exportStockReport(format: "csv" | "xls" | "pdf") {
    const r = await fetchStockRows();
    if (!r) return;
    if (format === "csv") downloadCsv("stock-report.csv", [r.headers, ...r.rows]);
    else if (format === "xls") downloadXls("stock-report.xls", [r.headers, ...r.rows]);
    else await downloadPdf("stock-report.pdf", "Stock Report", r.headers, r.rows);
  }

  async function printStockReport() {
    const r = await fetchStockRows();
    if (!r) return;
    printHtml("Stock Report", tableHtml(r.headers, r.rows));
  }

  async function exportPurchaseReport(format: "csv" | "xls" | "pdf") {
    const r = await fetchPurchaseRows();
    if (!r) return;
    if (format === "csv") downloadCsv("purchase-report.csv", [r.headers, ...r.rows]);
    else if (format === "xls") downloadXls("purchase-report.xls", [r.headers, ...r.rows]);
    else await downloadPdf("purchase-report.pdf", "Purchase Report", r.headers, r.rows);
  }

  async function printPurchaseReport() {
    const r = await fetchPurchaseRows();
    if (!r) return;
    printHtml("Purchase Report", tableHtml(r.headers, r.rows));
  }

  async function fetchSupplierRows() {
    const { data, error } = await (supabase
      .from("purchases")
      .select("supplier,quantity,purchase_price,purchase_date,bill_number,items(name)")
      .eq("org", org) as any)
      .order("purchase_date", { ascending: false });
    if (error) { alert(error.message); return null; }
    const map = new Map<string, { orders: number; qty: number; spend: number; last: string; items: Set<string> }>();
    for (const p of (data || []) as any[]) {
      const key = p.supplier || "—";
      const v = map.get(key) || { orders: 0, qty: 0, spend: 0, last: "", items: new Set<string>() };
      v.orders += 1;
      v.qty += Number(p.quantity) || 0;
      v.spend += Number(p.purchase_price) || 0;
      if (!v.last || p.purchase_date > v.last) v.last = p.purchase_date;
      if (p.items?.name) v.items.add(p.items.name);
      map.set(key, v);
    }
    const headers = ["Supplier", "Orders", "Total qty", "Total spend", "Items supplied", "Last purchase"];
    const out = Array.from(map, ([s, v]) => [s, v.orders, v.qty, v.spend.toFixed(2), Array.from(v.items).join(", "), v.last || ""] as (string | number)[]);
    out.sort((a, b) => Number(b[2]) - Number(a[2]));
    return { headers, rows: out };
  }

  async function fetchIssueMaterialRows() {
    const { data, error } = await (supabase
      .from("transactions")
      .select("txn_number,indent_number,created_at,person_name,department,purpose,quantity,items(name,unit),issued_by")
      .eq("org", org) as any)
      .order("created_at", { ascending: false })
      .limit(5000);
    if (error) { alert(error.message); return null; }
    const ids = Array.from(new Set((data as any[]).map((d) => d.issued_by).filter(Boolean)));
    let pmap = new Map<string, any>();
    if (ids.length) {
      const { data: profs } = await supabase.from("profiles").select("id,full_name,email").in("id", ids);
      pmap = new Map((profs || []).map((p: any) => [p.id, p]));
    }
    const headers = ["TXN", "Indent No.", "Date", "Person", "Department", "Material", "Qty", "Unit", "Purpose", "Issued by"];
    const out = (data || []).map((t: any) => {
      const pr = pmap.get(t.issued_by);
      return [
        t.txn_number, t.indent_number || "", new Date(t.created_at).toLocaleDateString(),
        t.person_name, t.department || "", t.items?.name || "", t.quantity, t.items?.unit || "",
        t.purpose || "", pr?.full_name || pr?.email || "",
      ] as (string | number)[];
    });
    return { headers, rows: out };
  }

  async function fetchMonthlyConsumptionRows() {
    const { data, error } = await (supabase
      .from("transactions")
      .select("quantity,created_at,items(name,unit)")
      .eq("org", org) as any)
      .order("created_at", { ascending: false })
      .limit(10000);
    if (error) { alert(error.message); return null; }
    const map = new Map<string, { txns: number; qty: number; unit: string; item: string }>();
    for (const t of (data || []) as any[]) {
      const d = new Date(t.created_at);
      const month = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      const item = t.items?.name || "—";
      const key = `${month}||${item}`;
      const v = map.get(key) || { txns: 0, qty: 0, unit: t.items?.unit || "", item };
      v.txns += 1;
      v.qty += Number(t.quantity) || 0;
      map.set(key, v);
    }
    const headers = ["Month", "Item", "Transactions", "Consumed qty", "Unit"];
    const out = Array.from(map, ([k, v]) => {
      const [month] = k.split("||");
      return [month, v.item, v.txns, v.qty, v.unit] as (string | number)[];
    });
    out.sort((a, b) => String(b[0]).localeCompare(String(a[0])) || Number(b[3]) - Number(a[3]));
    return { headers, rows: out };
  }

  async function fetchLowStockRows() {
    const { data, error } = await (supabase
      .from("items")
      .select("name,category,unit,supplier,quantity,min_quantity,updated_at")
      .eq("org", org) as any)
      .order("name");
    if (error) { alert(error.message); return null; }
    const low = (data || []).filter((i: any) => Number(i.quantity ?? 0) <= Number(i.min_quantity ?? 0));
    const headers = ["Item", "Category", "Unit", "Supplier", "Available", "Minimum", "Shortfall", "Last updated"];
    const out = low.map((i: any) => [
      i.name, i.category || "", i.unit || "", i.supplier || "",
      i.quantity, i.min_quantity, Number(i.min_quantity) - Number(i.quantity),
      new Date(i.updated_at).toLocaleDateString(),
    ] as (string | number)[]);
    return { headers, rows: out };
  }

  async function fetchOrderStockRows() {
    const { data, error } = await (supabase
      .from("orders")
      .select("order_date,item_name,category,quantity,supplier,budget_price,status,notes")
      .eq("org", org) as any)
      .order("order_date", { ascending: false });
    if (error) { alert(error.message); return null; }
    const headers = ["Date", "Item", "Category", "Qty", "Supplier", "Budget price", "Status", "Notes"];
    const out = (data || []).map((o: any) => [
      o.order_date, o.item_name, o.category || "", o.quantity, o.supplier || "",
      o.budget_price ?? "", o.status, o.notes || "",
    ] as (string | number)[]);
    const totalQty = (data || []).reduce((s: number, o: any) => s + (Number(o.quantity) || 0), 0);
    const totalBudget = (data || []).reduce((s: number, o: any) => s + (Number(o.budget_price) || 0), 0);
    out.push(["TOTAL", "", "", totalQty, "", totalBudget, "", ""]);
    return { headers, rows: out };
  }

  async function fetchReturnRows() {
    const { data, error } = await (supabase
      .from("returns")
      .select("return_number,quantity,note,created_at,items(name,category,unit),txn_id,transactions(person_name,department)")
      .eq("org", org) as any)
      .order("created_at", { ascending: false });
    if (error) { alert(error.message); return null; }
    const headers = ["Return #", "Date", "Item", "Category", "Qty", "Unit", "Person", "Department", "Note"];
    const out = (data || []).map((r: any) => [
      r.return_number,
      new Date(r.created_at).toLocaleDateString(),
      r.items?.name || "",
      r.items?.category || "",
      r.quantity,
      r.items?.unit || "",
      r.transactions?.person_name || "",
      r.transactions?.department || "",
      r.note || "",
    ] as (string | number)[]);
    const totalQty = (data || []).reduce((s: number, r: any) => s + (Number(r.quantity) || 0), 0);
    out.push(["TOTAL", "", "", "", totalQty, "", "", "", ""]);
    return { headers, rows: out };
  }

  async function fetchUserwiseRows() {
    const userMap = new Map(users.map((u) => [u.id, u.full_name || u.email]));
    const userFilter = userwiseUserId || null;
    const fromIso = userwiseFrom ? new Date(userwiseFrom + "T00:00:00").toISOString() : null;
    const toIso = userwiseTo ? new Date(userwiseTo + "T23:59:59").toISOString() : null;

    let auditQuery = (supabase.from("audit_log").select("created_at,user_id,user_email,action,details").eq("org", org) as any).order("created_at", { ascending: false }).limit(5000);
    if (userFilter) auditQuery = auditQuery.eq("user_id", userFilter);
    if (fromIso) auditQuery = auditQuery.gte("created_at", fromIso);
    if (toIso) auditQuery = auditQuery.lte("created_at", toIso);
    const { data: audit, error: auditErr } = await auditQuery;
    if (auditErr) { alert(auditErr.message); return null; }

    let purQuery = (supabase.from("purchases").select("purchase_date,created_by,purchase_price,items(name)").eq("org", org) as any).order("purchase_date", { ascending: false }).limit(5000);
    if (userFilter) purQuery = purQuery.eq("created_by", userFilter);
    if (userwiseFrom) purQuery = purQuery.gte("purchase_date", userwiseFrom);
    if (userwiseTo) purQuery = purQuery.lte("purchase_date", userwiseTo);
    const { data: purs } = await purQuery;

    let reqQuery = (supabase.from("material_requests").select("updated_at,created_at,status,reviewed_by,items(name)").eq("org", org) as any).in("status", ["approved", "rejected"]).order("updated_at", { ascending: false }).limit(5000);
    if (userFilter) reqQuery = reqQuery.eq("reviewed_by", userFilter);
    if (fromIso) reqQuery = reqQuery.gte("updated_at", fromIso);
    if (toIso) reqQuery = reqQuery.lte("updated_at", toIso);
    const { data: reqs } = await reqQuery;

    type Row = { when: string; user: string; item: string; action: string; ts: number };
    const rows: Row[] = [];

    for (const a of (audit || []) as any[]) {
      const uname = userMap.get(a.user_id) || a.user_email || "—";
      const d = a.details && typeof a.details === "object" ? a.details : {};
      const item = d.item_name || d.item || "—";
      const ts = new Date(a.created_at).getTime();
      rows.push({ when: new Date(a.created_at).toLocaleString(), user: uname, item, action: a.action, ts });
    }
    for (const p of (purs || []) as any[]) {
      const ts = new Date(p.purchase_date).getTime();
      rows.push({
        when: new Date(p.purchase_date).toLocaleString(),
        user: userMap.get(p.created_by) || "—",
        item: p.items?.name || "—",
        action: `Recorded purchase${p.purchase_price ? ` (₹${p.purchase_price})` : ""}`,
        ts,
      });
    }
    for (const r of (reqs || []) as any[]) {
      const when = r.updated_at || r.created_at;
      const ts = new Date(when).getTime();
      rows.push({
        when: new Date(when).toLocaleString(),
        user: userMap.get(r.reviewed_by) || "—",
        item: r.items?.name || "—",
        action: `Request ${r.status === "approved" ? "Approved" : "Rejected"}`,
        ts,
      });
    }
    rows.sort((a, b) => b.ts - a.ts);

    const headers = ["Date / Time", "User", "Item", "Action"];
    const out = rows.map((r) => [r.when, r.user, r.item, r.action] as (string | number)[]);
    return { headers, rows: out };
  }

  type Fetcher = () => Promise<{ headers: string[]; rows: (string | number)[][] } | null>;
  async function runExport(fetcher: Fetcher, name: string, title: string, format: "csv" | "xls" | "pdf" | "print") {
    const r = await fetcher();
    if (!r) return;
    if (format === "csv") downloadCsv(`${name}.csv`, [r.headers, ...r.rows]);
    else if (format === "xls") downloadXls(`${name}.xls`, [r.headers, ...r.rows]);
    else if (format === "pdf") await downloadPdf(`${name}.pdf`, title, r.headers, r.rows);
    else printHtml(title, tableHtml(r.headers, r.rows));
  }

  function printIssuing() {
    const headers = [labelFor(mode), "Transactions", "Total quantity (by unit)"];
    const out = rows.map((r) => [r.key, r.count, formatUnitTotals(r.byUnit)]);
    printHtml(
      `Issuing Report — ${labelFor(mode)}`,
      tableHtml(headers, out as (string | number)[][]),
    );
  }

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold">Reports</h1>
          <p className="text-sm text-muted-foreground">
            Aggregated views and exportable stock / purchase reports.
          </p>
        </div>
      </header>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {([
          { title: "Purchase report", icon: ShoppingCart, desc: "All stock-in entries with bill, supplier and price.", fetcher: fetchPurchaseRows, name: "purchase-report", pdfTitle: "Purchase Report" },
          { title: "Supplier report", icon: Truck, desc: "Suppliers with orders, quantity and total spend.", fetcher: fetchSupplierRows, name: "supplier-report", pdfTitle: "Supplier Report" },
          { title: "Issue material report", icon: ClipboardList, desc: "All issued materials with indent, person and purpose.", fetcher: fetchIssueMaterialRows, name: "issue-material-report", pdfTitle: "Issue Material Report" },
          { title: "Monthly consumption", icon: CalendarRange, desc: "Consumption grouped by month and item.", fetcher: fetchMonthlyConsumptionRows, name: "monthly-consumption-report", pdfTitle: "Monthly Consumption Report" },
          { title: "Low stock report", icon: AlertTriangle, desc: "Items below minimum stock level with shortfall.", fetcher: fetchLowStockRows, name: "low-stock-report", pdfTitle: "Low Stock Report" },
          { title: "Order stock report", icon: ClipboardCheck, desc: "Pending and received stock orders with budget.", fetcher: fetchOrderStockRows, name: "order-stock-report", pdfTitle: "Order Stock Report" },
          { title: "Return report", icon: Undo2, desc: "All returned materials with person, department and notes.", fetcher: fetchReturnRows, name: "return-report", pdfTitle: "Return Report" },
          { title: "Stock report", icon: Package, desc: "Current item list with available quantity, min stock and supplier.", fetcher: fetchStockRows, name: "stock-report", pdfTitle: "Stock Report" },
        ] as const).map((c) => {
          const Icon = c.icon;
          return (
            <div key={c.name} className="rounded-lg border bg-card p-4">
              <div className="flex items-center gap-2 font-semibold">
                <Icon className="h-4 w-4 text-primary" /> {c.title}
              </div>
              <p className="mt-1 text-xs text-muted-foreground">{c.desc}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button onClick={() => runExport(c.fetcher, c.name, c.pdfTitle, "csv")} className="inline-flex items-center gap-1.5 rounded border px-3 py-1.5 text-sm hover:bg-accent">
                  <FileSpreadsheet className="h-3.5 w-3.5" /> CSV
                </button>
                <button onClick={() => runExport(c.fetcher, c.name, c.pdfTitle, "xls")} className="inline-flex items-center gap-1.5 rounded border px-3 py-1.5 text-sm hover:bg-accent">
                  <FileSpreadsheet className="h-3.5 w-3.5" /> Excel
                </button>
                <button onClick={() => runExport(c.fetcher, c.name, c.pdfTitle, "pdf")} className="inline-flex items-center gap-1.5 rounded border px-3 py-1.5 text-sm hover:bg-accent">
                  <FileText className="h-3.5 w-3.5" /> PDF
                </button>
                <button onClick={() => runExport(c.fetcher, c.name, c.pdfTitle, "print")} className="inline-flex items-center gap-1.5 rounded border px-3 py-1.5 text-sm hover:bg-accent">
                  <Printer className="h-3.5 w-3.5" /> Print
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Userwise report card */}
      <div className="rounded-lg border bg-card p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 font-semibold">
              <Users className="h-4 w-4 text-primary" /> Userwise report
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              Everything a user did in the system — issues, purchases and audit activity.
            </p>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <label className="block">
              <span className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">From</span>
              <input type="date" value={userwiseFrom} onChange={(e) => setUserwiseFrom(e.target.value)} className="mt-1 block rounded border bg-background px-2 py-1.5 text-sm" />
            </label>
            <label className="block">
              <span className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">To</span>
              <input type="date" value={userwiseTo} onChange={(e) => setUserwiseTo(e.target.value)} className="mt-1 block rounded border bg-background px-2 py-1.5 text-sm" />
            </label>
            <select
              value={userwiseUserId}
              onChange={(e) => setUserwiseUserId(e.target.value)}
              className="rounded border bg-background px-3 py-2 text-sm"
            >
              <option value="">All users</option>
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.full_name || u.email}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <button onClick={() => runExport(fetchUserwiseRows, "userwise-report", "Userwise Report", "csv")} className="inline-flex items-center gap-1.5 rounded border px-3 py-1.5 text-sm hover:bg-accent">
            <FileSpreadsheet className="h-3.5 w-3.5" /> CSV
          </button>
          <button onClick={() => runExport(fetchUserwiseRows, "userwise-report", "Userwise Report", "xls")} className="inline-flex items-center gap-1.5 rounded border px-3 py-1.5 text-sm hover:bg-accent">
            <FileSpreadsheet className="h-3.5 w-3.5" /> Excel
          </button>
          <button onClick={() => runExport(fetchUserwiseRows, "userwise-report", "Userwise Report", "pdf")} className="inline-flex items-center gap-1.5 rounded border px-3 py-1.5 text-sm hover:bg-accent">
            <FileText className="h-3.5 w-3.5" /> PDF
          </button>
          <button onClick={() => runExport(fetchUserwiseRows, "userwise-report", "Userwise Report", "print")} className="inline-flex items-center gap-1.5 rounded border px-3 py-1.5 text-sm hover:bg-accent">
            <Printer className="h-3.5 w-3.5" /> Print
          </button>
        </div>
      </div>


      {/* Issuing report controls */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-md border bg-card p-1 text-sm">
          {(["daily", "monthly", "item", "person"] as Mode[]).map((m) => (
            <button
              key={m}
              onClick={() => setMode(m)}
              className={`rounded px-3 py-1.5 capitalize ${
                mode === m ? "bg-primary text-primary-foreground" : "hover:bg-accent"
              }`}
            >
              {m === "item" ? "Item-wise" : m === "person" ? "Person-wise" : m}
            </button>
          ))}
        </div>
        <div className="flex gap-2">
          <button
            onClick={exportIssuingCsv}
            className="inline-flex items-center gap-1.5 rounded-md border bg-card px-3 py-2 text-sm"
          >
            <Download className="h-4 w-4" /> Issuing CSV
          </button>
          <button
            onClick={printIssuing}
            className="inline-flex items-center gap-1.5 rounded-md border bg-card px-3 py-2 text-sm"
          >
            <Printer className="h-4 w-4" /> Print Issuing
          </button>
        </div>
      </div>

      <div className="grid gap-3 rounded-lg border bg-card p-4 sm:grid-cols-3">
        <select
          value={itemId}
          onChange={(e) => setItemId(e.target.value)}
          className="rounded border bg-background px-3 py-2 text-sm"
        >
          <option value="">All products</option>
          {items.map((i) => (
            <option key={i.id} value={i.id}>
              {i.name}
            </option>
          ))}
        </select>
        <input
          type="date"
          value={from}
          onChange={(e) => setFrom(e.target.value)}
          className="rounded border bg-background px-3 py-2 text-sm"
          placeholder="From"
        />
        <input
          type="date"
          value={to}
          onChange={(e) => setTo(e.target.value)}
          className="rounded border bg-background px-3 py-2 text-sm"
          placeholder="To"
        />
      </div>

      <div className="overflow-hidden rounded-lg border bg-card">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-left text-xs uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="px-4 py-2">{labelFor(mode)}</th>
              <th className="px-3 py-2 text-right">Transactions</th>
              <th className="px-3 py-2 text-right">Total quantity (by unit)</th>
            </tr>
          </thead>
          <tbody>
            {isLoading && (
              <tr>
                <td colSpan={3} className="px-4 py-10 text-center text-muted-foreground">
                  Loading…
                </td>
              </tr>
            )}
            {!isLoading &&
              rows.map((r) => (
                <tr key={r.key} className="border-t">
                  <td className="px-4 py-2 font-medium">{r.key}</td>
                  <td className="px-3 py-2 text-right">{r.count}</td>
                  <td className="px-3 py-2 text-right whitespace-pre">{formatUnitTotals(r.byUnit)}</td>
                </tr>
              ))}
            {!isLoading && rows.length === 0 && (
              <tr>
                <td colSpan={3} className="px-4 py-10 text-center text-muted-foreground">
                  No data.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="overflow-hidden rounded-lg border bg-card">
        <div className="border-b px-4 py-2 text-sm font-semibold">Detailed entries</div>
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-left text-xs uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="px-4 py-2">TXN</th>
              <th className="px-3 py-2">Indent No.</th>
              <th className="px-3 py-2">Date</th>
              <th className="px-3 py-2">Person</th>
              <th className="px-3 py-2">Material</th>
              <th className="px-3 py-2 text-right">Qty</th>
              <th className="px-3 py-2">Unit</th>
              <th className="px-3 py-2">Issued by</th>
            </tr>
          </thead>
          <tbody>
            {data.slice(0, 200).map((t) => (
              <tr key={t.id} className="border-t">
                <td className="px-4 py-2 font-mono text-xs">{t.txn_number}</td>
                <td className="px-3 py-2 font-medium">{t.indent_number || "—"}</td>
                <td className="px-3 py-2">{new Date(t.created_at).toLocaleDateString()}</td>
                <td className="px-3 py-2">{t.person_name}</td>
                <td className="px-3 py-2">{t.items?.name || "—"}</td>
                <td className="px-3 py-2 text-right">{t.quantity}</td>
                <td className="px-3 py-2 text-muted-foreground">{t.items?.unit || "—"}</td>
                <td className="px-3 py-2">
                  {t.profile?.full_name || t.profile?.email || "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function groupBy(data: any[], keyFn: (t: any) => string) {
  const m = new Map<string, { count: number; qty: number; byUnit: Record<string, number> }>();
  for (const t of data) {
    const k = keyFn(t);
    const v = m.get(k) || { count: 0, qty: 0, byUnit: {} };
    v.count += 1;
    v.qty += t.quantity;
    const unit = t.items?.unit || "unit";
    v.byUnit[unit] = (v.byUnit[unit] || 0) + (t.quantity || 0);
    m.set(k, v);
  }
  return Array.from(m, ([key, v]) => ({ key, ...v })).sort((a, b) => b.qty - a.qty);
}

function labelFor(m: Mode) {
  return m === "daily" ? "Date" : m === "monthly" ? "Month" : m === "item" ? "Item" : "Person";
}

function formatUnitTotals(byUnit: Record<string, number>) {
  const entries = Object.entries(byUnit);
  if (entries.length === 0) return "0";
  return entries.map(([u, q]) => `${q} ${u}`).join("\n");
}
