import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useIsAdmin } from "@/lib/use-auth";
import { useOrg, ORG_META } from "@/lib/department";
import { useMemo, useState } from "react";
import {
  Pencil,
  Trash2,
  Plus,
  X,
  Tag,
  Upload,
  PackagePlus,
  AlertTriangle,
  Download,
  FileSpreadsheet,
  FileText,
} from "lucide-react";
import { toast } from "sonner";
import { downloadCsv, downloadXls, downloadPdf } from "@/lib/exporters";
import { usePagination, PageSizeSelect, PaginationBar } from "@/lib/pagination";
import { logAudit } from "@/lib/audit";

import { useServerFn } from "@tanstack/react-start";
import { deleteItem as deleteItemServerFn } from "@/lib/stock.functions";
import { PageSkeleton } from "@/components/ui/page-skeleton";

export const Route = createFileRoute("/_authenticated/stock")({
  head: () => ({ meta: [{ title: "Stock — AEMS Stock" }] }),
  pendingComponent: PageSkeleton,
  component: StockPage,
});

// Standard units offered across the app.
export const UNIT_OPTIONS = ["number", "box", "packet", "ml", "litre", "gram", "kg", "meter", "dozen"] as const;

type StatusFilter = "all" | "ok" | "low";

function StockPage() {
  const { user } = Route.useRouteContext();
  const { data: isAdmin } = useIsAdmin(user?.id);
  const { current: org, meta } = useOrg();
  const qc = useQueryClient();
  const [editing, setEditing] = useState<any | null>(null);
  const deleteItemFn = useServerFn(deleteItemServerFn);
  const [adding, setAdding] = useState(false);
  const [bulkAdding, setBulkAdding] = useState(false);
  const [stockingItem, setStockingItem] = useState<any | null>(null);
  const [managingCats, setManagingCats] = useState(false);
  const [q, setQ] = useState("");
  const [catFilter, setCatFilter] = useState<string>("");
  const [itemFilter, setItemFilter] = useState<string>("");
  const [unitFilter, setUnitFilter] = useState<string>("");
  const [supplierFilter, setSupplierFilter] = useState<string>("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [exportOpen, setExportOpen] = useState(false);

  const { data: items = [] } = useQuery({
    queryKey: ["items", org],
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("items").select("*").eq("org", org).order("name");
      if (error) throw error;
      return data as any[];
    },
  });

  const userIds = useMemo(
    () =>
      Array.from(
        new Set(
          (items as any[]).flatMap((i) => [i.updated_by, i.created_by]).filter(Boolean),
        ),
      ),
    [items],
  );

  const { data: profiles = [] } = useQuery({
    queryKey: ["profiles-for-items", userIds.join(",")],
    enabled: userIds.length > 0,
    queryFn: async () => {
      const { data } = await supabase
        .from("profiles")
        .select("id,full_name,email")
        .in("id", userIds);
      return data || [];
    },
  });
  const pmap = useMemo(
    () => new Map((profiles as any[]).map((p) => [p.id, p])),
    [profiles],
  );
  const entryUser = (id?: string | null) => {
    if (!id) return "—";
    const p = pmap.get(id);
    return p?.full_name || p?.email || "—";
  };

  const { data: categories = [] } = useQuery({
    queryKey: ["categories", org],
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("categories").select("*").eq("org", org).order("name");
      if (error) throw error;
      return data as { id: string; name: string }[];
    },
  });

  const filtered = useMemo(() => (items as any[]).filter((i) => {
    if (catFilter && i.category !== catFilter) return false;
    if (itemFilter && i.id !== itemFilter) return false;
    if (unitFilter && (i.unit || "") !== unitFilter) return false;
    if (supplierFilter && (i.supplier || "") !== supplierFilter) return false;
    if (statusFilter === "low" && !(Number(i.quantity ?? 0) <= Number(i.min_quantity ?? 0))) return false;
    if (statusFilter === "ok" && Number(i.quantity ?? 0) <= Number(i.min_quantity ?? 0)) return false;
    if (!q) return true;
    const s = q.toLowerCase();
    return i.name.toLowerCase().includes(s) || (i.category || "").toLowerCase().includes(s);
  }), [items, catFilter, itemFilter, unitFilter, supplierFilter, statusFilter, q]);

  const { page, setPage, pageSize, setPageSize, paged, total, totalPages } =
    usePagination(filtered, 50);

  const uniqueUnits = useMemo(
    () => Array.from(new Set((items as any[]).map((i) => i.unit).filter(Boolean))).sort(),
    [items],
  );
  const uniqueSuppliers = useMemo(
    () => Array.from(new Set((items as any[]).map((i) => i.supplier).filter(Boolean))).sort(),
    [items],
  );

  async function remove(id: string) {
    if (!confirm("Delete this item?")) return;
    try {
      await deleteItemFn({ data: { id } });
      qc.invalidateQueries({ queryKey: ["items"] });
      toast.success("Deleted");
    } catch (e: any) {
      toast.error(e?.message ?? "Failed to delete");
    }
  }

  function buildExport() {
    const headers = [
      "Name",
      "Category",
      "Available",
      "Unit",
      "Minimum",
      "Supplier",
      "Status",
      "Log Book No.",
      "Last updated",
      "Entry user",
    ];
    const rows = filtered.map((i: any) => [
      i.name,
      i.category || "",
      i.quantity,
      i.unit || "",
      i.min_quantity,
      i.supplier || "",
      i.quantity <= i.min_quantity ? "Low Stock" : "OK",
      i.logbook_number ?? "",
      new Date(i.updated_at).toLocaleDateString(),
      entryUser(i.updated_by || i.created_by),
    ] as (string | number)[]);
    return { headers, rows };
  }

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold">Stock</h1>
          <p className="text-sm text-muted-foreground">
            Items, available quantity, and stock-in.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search by name…"
            className="rounded-md border bg-background px-3 py-2 text-sm"
          />
          <select
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value)}
            className="rounded-md border bg-background px-3 py-2 text-sm"
          >
            <option value="">All categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.name}>
                {c.name}
              </option>
            ))}
          </select>
          <select
            value={itemFilter}
            onChange={(e) => setItemFilter(e.target.value)}
            className="rounded-md border bg-background px-3 py-2 text-sm"
          >
            <option value="">All items</option>
            {(items as any[]).map((i) => (
              <option key={i.id} value={i.id}>
                {i.name}
              </option>
            ))}
          </select>
          <select
            value={unitFilter}
            onChange={(e) => setUnitFilter(e.target.value)}
            className="rounded-md border bg-background px-3 py-2 text-sm"
          >
            <option value="">All units</option>
            {uniqueUnits.map((u) => (
              <option key={u} value={u}>
                {u}
              </option>
            ))}
          </select>
          <select
            value={supplierFilter}
            onChange={(e) => setSupplierFilter(e.target.value)}
            className="rounded-md border bg-background px-3 py-2 text-sm"
          >
            <option value="">All suppliers</option>
            {uniqueSuppliers.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <div className="inline-flex overflow-hidden rounded-md border bg-background text-sm">
            {(
              [
                { v: "all", label: "All" },
                { v: "ok", label: "OK" },
                { v: "low", label: "Low Stock" },
              ] as { v: StatusFilter; label: string }[]
            ).map((opt) => (
              <button
                key={opt.v}
                onClick={() => setStatusFilter(opt.v)}
                className={`px-3 py-2 ${
                  statusFilter === opt.v
                    ? opt.v === "low"
                      ? "bg-destructive text-destructive-foreground"
                      : opt.v === "ok"
                        ? "bg-success/20 text-foreground"
                        : "bg-primary text-primary-foreground"
                    : "hover:bg-muted"
                }`}
                title={`Show ${opt.label}`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <PageSizeSelect value={pageSize} onChange={setPageSize} />
          <div className="relative">
            <button
              onClick={() => setExportOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-md border bg-card px-3 py-2 text-sm"
            >
              <Download className="h-4 w-4" /> Export
            </button>
            {exportOpen && (
              <div
                className="absolute right-0 z-20 mt-1 w-44 overflow-hidden rounded-md border bg-card shadow-lg"
                onMouseLeave={() => setExportOpen(false)}
              >
                <button
                  onClick={() => {
                    const { headers, rows } = buildExport();
                    downloadCsv("stock.csv", [headers, ...rows]);
                    setExportOpen(false);
                  }}
                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-muted"
                >
                  <FileSpreadsheet className="h-4 w-4" /> CSV
                </button>
                <button
                  onClick={() => {
                    const { headers, rows } = buildExport();
                    downloadXls("stock.xls", [headers, ...rows]);
                    setExportOpen(false);
                  }}
                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-muted"
                >
                  <FileSpreadsheet className="h-4 w-4" /> Excel (.xls)
                </button>
                <button
                  onClick={async () => {
                    const { headers, rows } = buildExport();
                    await downloadPdf("stock.pdf", "Stock", headers, rows);
                    setExportOpen(false);
                  }}
                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-muted"
                >
                  <FileText className="h-4 w-4" /> PDF
                </button>
              </div>
            )}
          </div>
          <button
            onClick={() => setManagingCats(true)}
            className="inline-flex items-center gap-1.5 rounded-md border px-3 py-2 text-sm"
          >
            <Tag className="h-4 w-4" /> Categories
          </button>
          <button
            onClick={() => setAdding(true)}
            className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-2 text-sm text-primary-foreground"
          >
            <Plus className="h-4 w-4" /> Add item
          </button>
          <button
            onClick={() => setBulkAdding(true)}
            className="inline-flex items-center gap-1.5 rounded-md border border-primary/40 bg-primary/10 px-3 py-2 text-sm text-primary"
          >
            <PackagePlus className="h-4 w-4" /> Bulk add
          </button>

        </div>
      </header>

      <div className="overflow-x-auto rounded-lg border bg-card">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-left text-xs uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="px-4 py-2">Name</th>
              <th className="px-3 py-2">Category</th>
              <th className="px-3 py-2 text-right">Available</th>
              <th className="px-3 py-2">Unit</th>
              <th className="px-3 py-2 text-right">Min</th>
              <th className="px-3 py-2">Supplier</th>
              <th className="px-3 py-2">Status</th>
              <th className="px-3 py-2">Log Book No.</th>
              <th className="px-3 py-2">Last updated</th>
              <th className="px-3 py-2 w-32"></th>
            </tr>
          </thead>
          <tbody>
            {paged.map((i: any) => (
              <tr
                key={i.id}
                className={`border-t ${Number(i.quantity ?? 0) <= Number(i.min_quantity ?? 0) ? "bg-destructive/5" : ""}`}
              >
                <td className="px-4 py-2 font-medium">{i.name}</td>
                <td className="px-3 py-2 text-muted-foreground">{i.category || "—"}</td>
                <td className="px-3 py-2 text-right">{i.quantity}</td>
                <td className="px-3 py-2 text-muted-foreground">{i.unit || "—"}</td>
                <td className="px-3 py-2 text-right text-muted-foreground">{i.min_quantity}</td>
                <td className="px-3 py-2 text-muted-foreground">{i.supplier || "—"}</td>
                <td className="px-3 py-2">
                  {Number(i.quantity ?? 0) <= Number(i.min_quantity ?? 0) ? (
                    <span className="inline-flex items-center gap-1 rounded bg-destructive/15 px-2 py-0.5 text-xs font-medium text-destructive">
                      <AlertTriangle className="h-3 w-3" /> Low Stock
                    </span>
                  ) : (
                    <span className="rounded bg-success/15 px-2 py-0.5 text-xs font-medium text-success">
                      OK
                    </span>
                  )}
                </td>
                <td className="px-3 py-2 text-muted-foreground">{i.logbook_number ?? "—"}</td>
                <td className="px-3 py-2 text-muted-foreground text-xs">
                  {new Date(i.updated_at).toLocaleDateString()} ·{" "}
                  {entryUser(i.updated_by || i.created_by)}
                </td>
                <td className="px-3 py-2">
                  <div className="flex gap-1">
                    <button
                      onClick={() => setStockingItem(i)}
                      title="Add stock"
                      className="rounded p-1.5 text-primary hover:bg-primary/10"
                    >
                      <PackagePlus className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() => setEditing(i)}
                      title="Edit"
                      className="rounded p-1.5 hover:bg-accent"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() => remove(i.id)}
                      title="Delete"
                      className="rounded p-1.5 hover:bg-destructive/10 text-destructive"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>

                  </div>
                </td>
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={9} className="px-4 py-10 text-center text-muted-foreground">
                  No items.
                </td>
              </tr>
            )}
          </tbody>
        </table>
        <PaginationBar
          page={page}
          totalPages={totalPages}
          total={total}
          pageSize={pageSize}
          onPageChange={setPage}
        />
      </div>

      {(adding || editing) && (
        <ItemDialog
          org={org}
          item={editing}
          categories={categories}
          onClose={() => {
            setAdding(false);
            setEditing(null);
          }}
        />
      )}
      {bulkAdding && (
        <BulkItemDialog
          org={org}
          categories={categories}
          onClose={() => setBulkAdding(false)}
        />
      )}
      {stockingItem && <AddStockDialog org={org} item={stockingItem} onClose={() => setStockingItem(null)} />}
      {managingCats && (
        <CategoriesDialog org={org} categories={categories} onClose={() => setManagingCats(false)} />
      )}
    </div>
  );
}

function ItemDialog({ org, item, categories, onClose }: { org: string; item: any | null; categories: { id: string; name: string }[]; onClose: () => void }) {
  const qc = useQueryClient();
  const today = new Date().toISOString().slice(0, 10);
  const [f, setF] = useState({
    name: item?.name ?? "",
    category: item?.category ?? "",
    unit: item?.unit ?? "",
    supplier: item?.supplier ?? "",
    quantity: item?.quantity ?? 0,
    min_quantity: item?.min_quantity ?? 10,
    description: item?.description ?? "",
    manual_date: item?.manual_date ?? today,
    bill_number: item?.bill_number ?? "",
    logbook_number: item?.logbook_number ?? "" as string | number,
    purchase_price: "" as string | number,
  });
  const [newCat, setNewCat] = useState("");
  const [newUnit, setNewUnit] = useState("");
  const [addingUnit, setAddingUnit] = useState(false);
  const [unitSearch, setUnitSearch] = useState("");
  const [unitOpen, setUnitOpen] = useState(false);
  const [newSupplier, setNewSupplier] = useState("");
  const [addingSupplier, setAddingSupplier] = useState(false);
  const [supplierSearch, setSupplierSearch] = useState("");
  const [supplierOpen, setSupplierOpen] = useState(false);
  const [billFile, setBillFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);

  const { data: units = [] } = useQuery({
    queryKey: ["units", org],
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("units").select("id,name").eq("org", org).order("name");
      if (error) throw error;
      return data as { id: string; name: string }[];
    },
  });

  const filteredUnits = (units as { id: string; name: string }[]).filter((u) =>
    !unitSearch ? true : u.name.toLowerCase().includes(unitSearch.toLowerCase()),
  );

  const { data: suppliersList = [] } = useQuery({
    queryKey: ["suppliers", org],
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("suppliers").select("id,name").eq("org", org).order("name");
      if (error) return [] as { id: string; name: string }[];
      return data as { id: string; name: string }[];
    },
  });

  const filteredSuppliers = (suppliersList as { id: string; name: string }[]).filter((s) =>
    !supplierSearch ? true : s.name.toLowerCase().includes(supplierSearch.toLowerCase()),
  );

  async function addCategory() {
    const name = newCat.trim();
    if (!name) return;
    const { error } = await (supabase as any).from("categories").insert({ name, org });
    if (error) return toast.error(error.message);
    await logAudit("create_category", name, { name });
    toast.success("Category added");
    setF({ ...f, category: name });
    setNewCat("");
    qc.invalidateQueries({ queryKey: ["categories"] });
  }

  async function addUnit() {
    const name = newUnit.trim();
    if (!name) return;
    const { error } = await (supabase as any).from("units").insert({ name, org });
    if (error) return toast.error(error.message);
    await logAudit("create_unit", name, { name });
    toast.success("Unit added");
    setF({ ...f, unit: name });
    setUnitSearch(name);
    setNewUnit("");
    setAddingUnit(false);
    qc.invalidateQueries({ queryKey: ["units", org] });
  }

  async function addSupplier() {
    const name = newSupplier.trim();
    if (!name) return;
    const { error } = await (supabase as any).from("suppliers").insert({ name, org });
    if (error) return toast.error(error.message);
    await logAudit("create_supplier", name, { name });
    toast.success("Supplier added");
    setF({ ...f, supplier: name });
    setSupplierSearch(name);
    setNewSupplier("");
    setAddingSupplier(false);
    qc.invalidateQueries({ queryKey: ["suppliers", org] });
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!f.name.trim()) { toast.error("Item name is required"); return; }
    if (!f.unit) { toast.error("Please choose a unit"); return; }
    if (Number(f.min_quantity) < 0) { toast.error("Minimum stock cannot be negative"); return; }
    if (!item && Number(f.quantity) < 0) { toast.error("Quantity cannot be negative"); return; }
    if (f.purchase_price !== "" && Number(f.purchase_price) < 0) { toast.error("Purchase price cannot be negative"); return; }
    setBusy(true);
    try {
      // Upload bill first (if provided) so we can persist the reference.
      let bill_url: string | null = null;
      let bill_name: string | null = null;
      if (billFile) {
        const ext = (billFile.name.split(".").pop() || "bin").toLowerCase();
        const allowed = ["pdf", "jpg", "jpeg", "png"];
        if (!allowed.includes(ext)) { toast.error("Only PDF, JPG, JPEG or PNG bills allowed"); setBusy(false); return; }
        const path = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}.${ext}`;
        const { error: upErr } = await supabase.storage.from("bills").upload(path, billFile, { contentType: billFile.type });
        if (upErr) { toast.error(upErr.message); setBusy(false); return; }
        bill_url = path;
        bill_name = billFile.name;
      }

      const payload: any = {
        org,
        name: f.name.trim(),
        category: f.category || null,
        unit: f.unit || null,
        supplier: f.supplier || null,
        quantity: Number(f.quantity),
        min_quantity: Number(f.min_quantity),
        description: f.description || null,
        manual_date: f.manual_date || null,
        bill_number: f.bill_number || null,
        logbook_number: f.logbook_number === "" ? null : Number(f.logbook_number),
        ...(bill_url ? { bill_url, bill_name } : {}),
      };
      let savedItemId: string | null = item?.id ?? null;
      if (item) {
        const { error } = await (supabase as any).from("items").update(payload).eq("id", item.id);
        if (error) { toast.error(error.message); setBusy(false); return; }
        const purchaseUpdate: any = {
          unit: f.unit || null,
          supplier: f.supplier || null,
          bill_number: f.bill_number || null,
        };
        if (bill_url) { purchaseUpdate.bill_url = bill_url; purchaseUpdate.bill_name = bill_name; }
        const { data: latestPurchase } = await (supabase as any).from("purchases").select("id").eq("item_id", item.id).eq("org", org).order("created_at", { ascending: false }).limit(1).maybeSingle();
        if (latestPurchase) { await (supabase as any).from("purchases").update(purchaseUpdate).eq("id", latestPurchase.id); }
        await logAudit("update_item", item.id, { item_name: payload.name, unit: payload.unit, quantity: payload.quantity, min_quantity: payload.min_quantity });
      } else {
        // Opening qty is handled via a purchase row (which increments stock via trigger).
        const insertPayload = { ...payload, quantity: 0 };
        const { data: inserted, error } = await (supabase as any).from("items").insert(insertPayload).select("id").single();
        if (error) { toast.error(error.message); setBusy(false); return; }
        savedItemId = inserted.id;
        await logAudit("create_item", savedItemId, { item_name: payload.name, unit: payload.unit, quantity: Number(f.quantity) });
        if (Number(f.quantity) > 0) {
          const { error: pErr } = await (supabase as any).from("purchases").insert({
            org,
            item_id: savedItemId,
            quantity: Number(f.quantity),
            unit: f.unit || null,
            supplier: f.supplier || null,
            purchase_date: f.manual_date || today,
            purchase_price: f.purchase_price === "" ? null : Number(f.purchase_price),
            bill_number: f.bill_number || null,
            bill_url,
            bill_name,
            remarks: "Opening stock",
          });
          if (pErr) { toast.error(pErr.message); setBusy(false); return; }
          await logAudit("add_stock", savedItemId, { item_name: payload.name, qty: Number(f.quantity), unit: payload.unit, remarks: "Opening stock" });
        }
      }
      toast.success(item ? "Updated" : "Added");
      qc.invalidateQueries({ queryKey: ["items"] });
      qc.invalidateQueries({ queryKey: ["purchases"] });
      qc.invalidateQueries({ queryKey: ["dashboard-stats"] });
      onClose();
    } catch (e: any) {
      toast.error(e?.message ?? "Failed to save item");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/50 backdrop-blur-sm p-4">
      <form onSubmit={save} className="w-full max-w-md rounded-2xl border bg-card p-6 shadow-2xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-semibold">{item ? "Edit item" : "Add item"}</h2>
          <button type="button" onClick={onClose} className="rounded p-1 hover:bg-accent"><X className="h-4 w-4" /></button>
        </div>
        <div className="mt-4 grid gap-3">
          <Lbl t="Item name *"><input required value={f.name} onChange={e=>setF({...f, name:e.target.value})} className="mt-1 block w-full rounded-lg border bg-background px-3 py-2 text-sm outline-none ring-ring/0 transition-all focus:ring-2 placeholder:text-muted-foreground/40" /></Lbl>
          <Lbl t="Category">
            <select value={f.category} onChange={e=>setF({...f, category:e.target.value})} className="mt-1 block w-full rounded-lg border bg-background px-3 py-2 text-sm outline-none ring-ring/0 transition-all focus:ring-2 placeholder:text-muted-foreground/40">
              <option value="">— None —</option>
              {categories.map((c) => <option key={c.id} value={c.name}>{c.name}</option>)}
            </select>
          </Lbl>
          <div className="flex gap-2">
            <input value={newCat} onChange={e=>setNewCat(e.target.value)} placeholder="Create new category" className="flex-1 rounded-lg border bg-background px-3 py-2 text-sm outline-none ring-ring/0 transition-all focus:ring-2" />
            <button type="button" onClick={addCategory} className="rounded-md border px-3 text-sm">Add</button>
          </div>
          <div className="grid grid-cols-[1fr_120px] gap-3">
            <div>
              <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Unit *</span>
              <div className="relative mt-1 flex gap-2">
                <div className="relative flex-1">
                  <input
                    value={unitSearch || f.unit}
                    onFocus={() => setUnitOpen(true)}
                    onChange={(e) => { setUnitSearch(e.target.value); setF({ ...f, unit: "" }); setUnitOpen(true); }}
                    onBlur={() => setTimeout(() => setUnitOpen(false), 150)}
                    placeholder="Search unit…"
                    className="!mt-0 block w-full rounded-lg border bg-background px-3 py-2 text-sm outline-none ring-ring/0 transition-all focus:ring-2"
                  />
                  {unitOpen && filteredUnits.length > 0 && (
                    <ul className="absolute z-30 mt-1 max-h-48 w-full overflow-y-auto rounded-md border bg-card shadow-lg">
                      {filteredUnits.map((u) => (
                        <li key={u.id}>
                          <button
                            type="button"
                            onMouseDown={(e) => { e.preventDefault(); setF({ ...f, unit: u.name }); setUnitSearch(u.name); setUnitOpen(false); }}
                            className="block w-full px-3 py-1.5 text-left text-sm hover:bg-muted"
                          >{u.name}</button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                <button type="button" onClick={() => setAddingUnit((v) => !v)} title="Create new unit" className="rounded-md border px-2 text-sm">
                  <Plus className="h-4 w-4" />
                </button>
              </div>
              {addingUnit && (
                <div className="mt-2 flex gap-2">
                  <input value={newUnit} onChange={(e) => setNewUnit(e.target.value)} placeholder="New unit name" className="!mt-0 flex-1 rounded-lg border bg-background px-3 py-2 text-sm outline-none ring-ring/0 transition-all focus:ring-2" />
                  <button type="button" onClick={addUnit} className="rounded-md border px-3 text-sm">Add</button>
                </div>
              )}
            </div>
            <Lbl t="Quantity *"><input type="number" min={0} step="0.001" required value={f.quantity} onChange={e=>setF({...f, quantity:Number(e.target.value)})} className="mt-1 block w-full rounded-lg border bg-background px-3 py-2 text-sm outline-none ring-ring/0 transition-all focus:ring-2 placeholder:text-muted-foreground/40" /></Lbl>
          </div>
          <div>
              <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Supplier name</span>
              <div className="relative mt-1 flex gap-2">
                <div className="relative flex-1">
                  <input
                    value={supplierSearch || f.supplier}
                    onFocus={() => setSupplierOpen(true)}
                    onChange={(e) => { setSupplierSearch(e.target.value); setF({ ...f, supplier: "" }); setSupplierOpen(true); }}
                    onBlur={() => setTimeout(() => setSupplierOpen(false), 150)}
                    placeholder="Search supplier…"
                    className="!mt-0 block w-full rounded-lg border bg-background px-3 py-2 text-sm outline-none ring-ring/0 transition-all focus:ring-2"
                  />
                  {supplierOpen && filteredSuppliers.length > 0 && (
                    <ul className="absolute z-30 mt-1 max-h-48 w-full overflow-y-auto rounded-md border bg-card shadow-lg">
                      {filteredSuppliers.map((s) => (
                        <li key={s.id}>
                          <button
                            type="button"
                            onMouseDown={(e) => { e.preventDefault(); setF({ ...f, supplier: s.name }); setSupplierSearch(s.name); setSupplierOpen(false); }}
                            className="block w-full px-3 py-1.5 text-left text-sm hover:bg-muted"
                          >{s.name}</button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                <button type="button" onClick={() => setAddingSupplier((v) => !v)} title="Create new supplier" className="rounded-md border px-2 text-sm">
                  <Plus className="h-4 w-4" />
                </button>
              </div>
              {addingSupplier && (
                <div className="mt-2 flex gap-2">
                  <input value={newSupplier} onChange={(e) => setNewSupplier(e.target.value)} placeholder="New supplier name" className="!mt-0 flex-1 rounded-lg border bg-background px-3 py-2 text-sm outline-none ring-ring/0 transition-all focus:ring-2" />
                  <button type="button" onClick={addSupplier} className="rounded-md border px-3 text-sm">Add</button>
                </div>
              )}
            </div>
          <div className="grid grid-cols-2 gap-3">
            <Lbl t="Manual date"><input type="date" value={f.manual_date} onChange={e=>setF({...f, manual_date:e.target.value})} className="mt-1 block w-full rounded-lg border bg-background px-3 py-2 text-sm outline-none ring-ring/0 transition-all focus:ring-2 placeholder:text-muted-foreground/40" /></Lbl>
            <Lbl t="Bill number"><input value={f.bill_number} onChange={e=>setF({...f, bill_number:e.target.value})} className="mt-1 block w-full rounded-lg border bg-background px-3 py-2 text-sm outline-none ring-ring/0 transition-all focus:ring-2 placeholder:text-muted-foreground/40" /></Lbl>
          </div>
          <Lbl t="Minimum stock *"><input type="number" min={0} step="0.001" required value={f.min_quantity} onChange={e=>setF({...f, min_quantity:Number(e.target.value)})} className="mt-1 block w-full rounded-lg border bg-background px-3 py-2 text-sm outline-none ring-ring/0 transition-all focus:ring-2 placeholder:text-muted-foreground/40" /></Lbl>
          <Lbl t="Purchase price"><input type="number" step="0.01" min={0} value={f.purchase_price} onChange={e=>setF({...f, purchase_price:e.target.value})} className="mt-1 block w-full rounded-lg border bg-background px-3 py-2 text-sm outline-none ring-ring/0 transition-all focus:ring-2 placeholder:text-muted-foreground/40" /></Lbl>
          <div>
            <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Bill upload (PDF, JPG, JPEG, PNG)</span>
            <label className="mt-1 flex cursor-pointer items-center gap-2 rounded-md border border-dashed bg-background px-3 py-2 text-sm text-muted-foreground hover:bg-accent/40">
              <Upload className="h-4 w-4" />
              <span>{billFile ? billFile.name : "Upload bill…"}</span>
              <input type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" className="hidden" onChange={(e)=>setBillFile(e.target.files?.[0] ?? null)} />
            </label>
          </div>
          <Lbl t="Remarks"><textarea rows={2} value={f.description} onChange={e=>setF({...f, description:e.target.value})} className="mt-1 block w-full rounded-lg border bg-background px-3 py-2 text-sm outline-none ring-ring/0 transition-all focus:ring-2 placeholder:text-muted-foreground/40" /></Lbl>
          <Lbl t="Log book number"><input type="number" min={0} value={f.logbook_number} onChange={e=>setF({...f, logbook_number:e.target.value})} className="mt-1 block w-full rounded-lg border bg-background px-3 py-2 text-sm outline-none ring-ring/0 transition-all focus:ring-2 placeholder:text-muted-foreground/40" /></Lbl>

          <button disabled={busy} className="mt-2 rounded-md bg-primary py-2.5 font-medium text-primary-foreground disabled:opacity-60">{busy ? "Saving…" : "Save"}</button>
        </div>
      </form>
    </div>
  );
}

function AddStockDialog({ org, item, onClose }: { org: string; item: any; onClose: () => void }) {
  const qc = useQueryClient();
  const today = new Date().toISOString().slice(0, 10);
  const [f, setF] = useState({
    quantity: 1,
    unit: item.unit ?? "",
    supplier: item.supplier ?? "",
    purchase_date: today,
    purchase_price: "" as string | number,
    bill_number: "",
    remarks: "",
  });
  const [billFile, setBillFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [unitSearch, setUnitSearch] = useState(item.unit ?? "");
  const [unitOpen, setUnitOpen] = useState(false);
  const [addingUnit, setAddingUnit] = useState(false);
  const [newUnit, setNewUnit] = useState("");
  const [newSupplier, setNewSupplier] = useState("");
  const [addingSupplier, setAddingSupplier] = useState(false);
  const [supplierSearch, setSupplierSearch] = useState(item.supplier ?? "");
  const [supplierOpen, setSupplierOpen] = useState(false);

  const { data: units = [] } = useQuery({
    queryKey: ["units", org],
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("units").select("id,name").eq("org", org).order("name");
      if (error) throw error;
      return data as { id: string; name: string }[];
    },
  });
  const filteredUnits = (units as { id: string; name: string }[]).filter((u) =>
    !unitSearch ? true : u.name.toLowerCase().includes(unitSearch.toLowerCase()),
  );

  const { data: suppliersList = [] } = useQuery({
    queryKey: ["suppliers", org],
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("suppliers").select("id,name").eq("org", org).order("name");
      if (error) return [] as { id: string; name: string }[];
      return data as { id: string; name: string }[];
    },
  });
  const filteredSuppliers = (suppliersList as { id: string; name: string }[]).filter((s) =>
    !supplierSearch ? true : s.name.toLowerCase().includes(supplierSearch.toLowerCase()),
  );

  async function addUnit() {
    const name = newUnit.trim();
    if (!name) return;
    const { error } = await (supabase as any).from("units").insert({ name, org });
    if (error) return toast.error(error.message);
    await logAudit("create_unit", name, { name });
    toast.success("Unit added");
    setF({ ...f, unit: name });
    setUnitSearch(name);
    setNewUnit("");
    setAddingUnit(false);
    qc.invalidateQueries({ queryKey: ["units", org] });
  }

  async function addSupplier() {
    const name = newSupplier.trim();
    if (!name) return;
    const { error } = await (supabase as any).from("suppliers").insert({ name, org });
    if (error) return toast.error(error.message);
    await logAudit("create_supplier", name, { name });
    toast.success("Supplier added");
    setF({ ...f, supplier: name });
    setSupplierSearch(name);
    setNewSupplier("");
    setAddingSupplier(false);
    qc.invalidateQueries({ queryKey: ["suppliers", org] });
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (Number(f.quantity) <= 0) { toast.error("Quantity must be greater than zero"); return; }
    if (f.purchase_price !== "" && Number(f.purchase_price) < 0) { toast.error("Purchase price cannot be negative"); return; }
    if (!f.purchase_date) { toast.error("Purchase date is required"); return; }
    setBusy(true);
    try {
      let bill_url: string | null = null;
      let bill_name: string | null = null;
      if (billFile) {
        const ext = (billFile.name.split(".").pop() || "bin").toLowerCase();
        const allowed = ["pdf", "jpg", "jpeg", "png"];
        if (!allowed.includes(ext)) { toast.error("Only PDF, JPG, JPEG or PNG bills allowed"); setBusy(false); return; }
        const path = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}.${ext}`;
        const { error: upErr } = await supabase.storage.from("bills").upload(path, billFile, { contentType: billFile.type });
        if (upErr) { toast.error(upErr.message); return; }
        bill_url = path;
        bill_name = billFile.name;
      }
      const { error } = await (supabase as any).from("purchases").insert({
        org,
        item_id: item.id,
        quantity: Number(f.quantity),
        unit: f.unit || null,
        supplier: f.supplier || null,
        purchase_date: f.purchase_date,
        purchase_price: f.purchase_price === "" ? null : Number(f.purchase_price),
        bill_number: f.bill_number || null,
        bill_url,
        bill_name,
        remarks: f.remarks || null,
      });
      if (error) return toast.error(error.message);
      await logAudit("add_stock", item.id, { item_name: item.name, qty: Number(f.quantity), unit: f.unit, supplier: f.supplier, remarks: f.remarks });
      await logAudit("create_purchase", null, { item_name: item.name, qty: Number(f.quantity), unit: f.unit, supplier: f.supplier });
      toast.success(`Added ${f.quantity} ${f.unit || "units"} to ${item.name}`);
      qc.invalidateQueries({ queryKey: ["items"] });
      qc.invalidateQueries({ queryKey: ["purchases"] });
      qc.invalidateQueries({ queryKey: ["dashboard-stats"] });
      onClose();
    } catch (e: any) {
      toast.error(e?.message ?? "Failed to add stock");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/50 backdrop-blur-sm p-4">
      <form onSubmit={save} className="w-full max-w-lg rounded-2xl border bg-card p-6 shadow-2xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-display text-lg font-semibold">Add stock</h2>
            <p className="text-xs text-muted-foreground">{item.name} · currently {item.quantity} {item.unit || "units"}</p>
          </div>
          <button type="button" onClick={onClose} className="rounded p-1 hover:bg-accent"><X className="h-4 w-4" /></button>
        </div>
        <div className="mt-4 grid gap-3">
          <div className="grid grid-cols-[1fr_140px] gap-3">
            <div>
              <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Unit *</span>
              <div className="relative mt-1 flex gap-2">
                <div className="relative flex-1">
                  <input
                    value={unitSearch || f.unit}
                    onFocus={() => setUnitOpen(true)}
                    onChange={(e) => { setUnitSearch(e.target.value); setF({ ...f, unit: "" }); setUnitOpen(true); }}
                    onBlur={() => setTimeout(() => setUnitOpen(false), 150)}
                    placeholder="Search unit…"
                    className="!mt-0 block w-full rounded-lg border bg-background px-3 py-2 text-sm outline-none ring-ring/0 transition-all focus:ring-2"
                  />
                  {unitOpen && filteredUnits.length > 0 && (
                    <ul className="absolute z-30 mt-1 max-h-48 w-full overflow-y-auto rounded-md border bg-card shadow-lg">
                      {filteredUnits.map((u) => (
                        <li key={u.id}>
                          <button
                            type="button"
                            onMouseDown={(e) => { e.preventDefault(); setF({ ...f, unit: u.name }); setUnitSearch(u.name); setUnitOpen(false); }}
                            className="block w-full px-3 py-1.5 text-left text-sm hover:bg-muted"
                          >{u.name}</button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                <button type="button" onClick={() => setAddingUnit((v) => !v)} title="Create new unit" className="rounded-md border px-2 text-sm">
                  <Plus className="h-4 w-4" />
                </button>
              </div>
              {addingUnit && (
                <div className="mt-2 flex gap-2">
                  <input value={newUnit} onChange={(e) => setNewUnit(e.target.value)} placeholder="New unit name" className="!mt-0 flex-1 rounded-lg border bg-background px-3 py-2 text-sm outline-none ring-ring/0 transition-all focus:ring-2" />
                  <button type="button" onClick={addUnit} className="rounded-md border px-3 text-sm">Add</button>
                </div>
              )}
            </div>
            <Lbl t="Quantity added *"><input required type="number" min={0} step="0.001" value={f.quantity} onChange={e=>setF({...f, quantity:Number(e.target.value)})} className="mt-1 block w-full rounded-lg border bg-background px-3 py-2 text-sm outline-none ring-ring/0 transition-all focus:ring-2 placeholder:text-muted-foreground/40" /></Lbl>
          </div>
          <div>
              <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Supplier</span>
              <div className="relative mt-1 flex gap-2">
                <div className="relative flex-1">
                  <input
                    value={supplierSearch || f.supplier}
                    onFocus={() => setSupplierOpen(true)}
                    onChange={(e) => { setSupplierSearch(e.target.value); setF({ ...f, supplier: "" }); setSupplierOpen(true); }}
                    onBlur={() => setTimeout(() => setSupplierOpen(false), 150)}
                    placeholder="Search supplier…"
                    className="!mt-0 block w-full rounded-lg border bg-background px-3 py-2 text-sm outline-none ring-ring/0 transition-all focus:ring-2"
                  />
                  {supplierOpen && filteredSuppliers.length > 0 && (
                    <ul className="absolute z-30 mt-1 max-h-48 w-full overflow-y-auto rounded-md border bg-card shadow-lg">
                      {filteredSuppliers.map((s) => (
                        <li key={s.id}>
                          <button
                            type="button"
                            onMouseDown={(e) => { e.preventDefault(); setF({ ...f, supplier: s.name }); setSupplierSearch(s.name); setSupplierOpen(false); }}
                            className="block w-full px-3 py-1.5 text-left text-sm hover:bg-muted"
                          >{s.name}</button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                <button type="button" onClick={() => setAddingSupplier((v) => !v)} title="Create new supplier" className="rounded-md border px-2 text-sm">
                  <Plus className="h-4 w-4" />
                </button>
              </div>
              {addingSupplier && (
                <div className="mt-2 flex gap-2">
                  <input value={newSupplier} onChange={(e) => setNewSupplier(e.target.value)} placeholder="New supplier name" className="!mt-0 flex-1 rounded-lg border bg-background px-3 py-2 text-sm outline-none ring-ring/0 transition-all focus:ring-2" />
                  <button type="button" onClick={addSupplier} className="rounded-md border px-3 text-sm">Add</button>
                </div>
              )}
            </div>
          <div className="grid grid-cols-2 gap-3">
            <Lbl t="Purchase date *"><input required type="date" value={f.purchase_date} onChange={e=>setF({...f, purchase_date:e.target.value})} className="mt-1 block w-full rounded-lg border bg-background px-3 py-2 text-sm outline-none ring-ring/0 transition-all focus:ring-2 placeholder:text-muted-foreground/40" /></Lbl>
            <Lbl t="Purchase price"><input type="number" step="0.01" min={0} value={f.purchase_price} onChange={e=>setF({...f, purchase_price:e.target.value})} className="mt-1 block w-full rounded-lg border bg-background px-3 py-2 text-sm outline-none ring-ring/0 transition-all focus:ring-2 placeholder:text-muted-foreground/40" /></Lbl>
          </div>
          <Lbl t="Bill number"><input value={f.bill_number} onChange={e=>setF({...f, bill_number:e.target.value})} className="mt-1 block w-full rounded-lg border bg-background px-3 py-2 text-sm outline-none ring-ring/0 transition-all focus:ring-2 placeholder:text-muted-foreground/40" /></Lbl>
          <div>
            <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Bill upload (image / PDF)</span>
            <label className="mt-1 flex cursor-pointer items-center gap-2 rounded-md border border-dashed bg-background px-3 py-2 text-sm text-muted-foreground hover:bg-accent/40">
              <Upload className="h-4 w-4" />
              <span>{billFile ? billFile.name : "Upload bill…"}</span>
              <input type="file" accept="image/*,application/pdf" className="hidden" onChange={(e)=>setBillFile(e.target.files?.[0] ?? null)} />
            </label>
          </div>
          <Lbl t="Remarks"><textarea rows={2} value={f.remarks} onChange={e=>setF({...f, remarks:e.target.value})} className="mt-1 block w-full rounded-lg border bg-background px-3 py-2 text-sm outline-none ring-ring/0 transition-all focus:ring-2 placeholder:text-muted-foreground/40" /></Lbl>

          <button disabled={busy} className="mt-2 rounded-lg bg-primary py-2.5 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-60">{busy ? "Saving…" : "Add to stock"}</button>
        </div>
      </form>
    </div>
  );
}

interface BulkItemRow {
  name: string;
  quantity: number;
  purchase_price: string;
}

function BulkItemDialog({ org, categories, onClose }: { org: string; categories: { id: string; name: string }[]; onClose: () => void }) {
  const qc = useQueryClient();
  const today = new Date().toISOString().slice(0, 10);
  const [category, setCategory] = useState("");
  const [unit, setUnit] = useState("");
  const [supplier, setSupplier] = useState("");
  const [minQuantity, setMinQuantity] = useState(10);
  const [billNumber, setBillNumber] = useState("");
  const [logbookNumber, setLogbookNumber] = useState("" as string | number);
  const [manualDate, setManualDate] = useState(today);
  const [billFile, setBillFile] = useState<File | null>(null);
  const [rows, setRows] = useState<BulkItemRow[]>([{ name: "", quantity: 1, purchase_price: "" }]);
  const [busy, setBusy] = useState(false);
  const [newCat, setNewCat] = useState("");
  const [newUnit, setNewUnit] = useState("");
  const [addingUnit, setAddingUnit] = useState(false);
  const [unitSearch, setUnitSearch] = useState("");
  const [unitOpen, setUnitOpen] = useState(false);
  const [newSupplier, setNewSupplier] = useState("");
  const [addingSupplier, setAddingSupplier] = useState(false);
  const [supplierSearch, setSupplierSearch] = useState("");
  const [supplierOpen, setSupplierOpen] = useState(false);

  const { data: units = [] } = useQuery({
    queryKey: ["units", org],
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("units").select("id,name").eq("org", org).order("name");
      if (error) throw error;
      return data as { id: string; name: string }[];
    },
  });
  const filteredUnits = (units as { id: string; name: string }[]).filter((u) =>
    !unitSearch ? true : u.name.toLowerCase().includes(unitSearch.toLowerCase()),
  );

  const { data: suppliersList = [] } = useQuery({
    queryKey: ["suppliers", org],
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("suppliers").select("id,name").eq("org", org).order("name");
      if (error) return [] as { id: string; name: string }[];
      return data as { id: string; name: string }[];
    },
  });
  const filteredSuppliers = (suppliersList as { id: string; name: string }[]).filter((s) =>
    !supplierSearch ? true : s.name.toLowerCase().includes(supplierSearch.toLowerCase()),
  );

  async function addCategory() {
    const name = newCat.trim();
    if (!name) return;
    const { error } = await (supabase as any).from("categories").insert({ name, org });
    if (error) return toast.error(error.message);
    await logAudit("create_category", name, { name });
    toast.success("Category added");
    setCategory(name);
    setNewCat("");
    qc.invalidateQueries({ queryKey: ["categories"] });
  }

  async function addUnit() {
    const name = newUnit.trim();
    if (!name) return;
    const { error } = await (supabase as any).from("units").insert({ name, org });
    if (error) return toast.error(error.message);
    await logAudit("create_unit", name, { name });
    toast.success("Unit added");
    setUnit(name);
    setUnitSearch(name);
    setNewUnit("");
    setAddingUnit(false);
    qc.invalidateQueries({ queryKey: ["units", org] });
  }

  async function addSupplier() {
    const name = newSupplier.trim();
    if (!name) return;
    const { error } = await (supabase as any).from("suppliers").insert({ name, org });
    if (error) return toast.error(error.message);
    await logAudit("create_supplier", name, { name });
    toast.success("Supplier added");
    setSupplier(name);
    setSupplierSearch(name);
    setNewSupplier("");
    setAddingSupplier(false);
    qc.invalidateQueries({ queryKey: ["suppliers", org] });
  }

  function updateRow(idx: number, field: keyof BulkItemRow, value: any) {
    setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, [field]: value } : r)));
  }

  function addRow() {
    setRows((prev) => [...prev, { name: "", quantity: 1, purchase_price: "" }]);
  }

  function removeRow(idx: number) {
    if (rows.length <= 1) return;
    setRows((prev) => prev.filter((_, i) => i !== idx));
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const validRows = rows.filter((r) => r.name.trim());
    if (validRows.length === 0) { toast.error("Add at least one item"); return; }
    setBusy(true);
    try {
      let bill_url: string | null = null;
      let bill_name: string | null = null;
      if (billFile) {
        const ext = (billFile.name.split(".").pop() || "bin").toLowerCase();
        const allowed = ["pdf", "jpg", "jpeg", "png"];
        if (!allowed.includes(ext)) { toast.error("Only PDF, JPG, JPEG or PNG bills allowed"); setBusy(false); return; }
        const path = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}.${ext}`;
        const { error: upErr } = await supabase.storage.from("bills").upload(path, billFile, { contentType: billFile.type });
        if (upErr) { toast.error(upErr.message); setBusy(false); return; }
        bill_url = path;
        bill_name = billFile.name;
      }

      const { data: existingItems = [] } = await (supabase as any)
        .from("items").select("id,name").eq("org", org);
      const existingMap = new Map((existingItems as any[]).map((i: any) => [i.name.toLowerCase(), i.id]));

      let created = 0;
      let addedStock = 0;
      let skipped = 0;

      for (const row of validRows) {
        const itemName = row.name.trim();
        let itemId: string;

        if (existingMap.has(itemName.toLowerCase())) {
          itemId = existingMap.get(itemName.toLowerCase());
        } else {
          const { data: inserted, error: insErr } = await (supabase as any).from("items").insert({
            org,
            name: itemName,
            category: category || null,
            unit: unit || null,
            supplier: supplier || null,
            quantity: 0,
            min_quantity: minQuantity,
            manual_date: manualDate || null,
            bill_number: billNumber || null,
            logbook_number: logbookNumber === "" ? null : Number(logbookNumber),
            ...(bill_url ? { bill_url, bill_name } : {}),
          }).select("id").single();
          if (insErr) { toast.error(`${itemName}: ${insErr.message}`); continue; }
          itemId = inserted.id;
          await logAudit("create_item", itemId, { item_name: itemName, unit, quantity: 0 });
          existingMap.set(itemName.toLowerCase(), itemId);
          created++;
        }

        if (Number(row.quantity) > 0) {
          const { error: pErr } = await (supabase as any).from("purchases").insert({
            org,
            item_id: itemId,
            quantity: Number(row.quantity),
            unit: unit || null,
            supplier: supplier || null,
            purchase_date: manualDate || today,
            purchase_price: row.purchase_price === "" ? null : Number(row.purchase_price),
            bill_number: billNumber || null,
            bill_url,
            bill_name,
            remarks: existingMap.has(itemName.toLowerCase()) ? null : "Bulk add",
          });
          if (pErr) { toast.error(`${itemName}: ${pErr.message}`); continue; }
          await logAudit("add_stock", itemId, { item_name: itemName, qty: Number(row.quantity), unit, supplier, remarks: "Bulk add" });
          addedStock++;
        }
      }

      toast.success(`Done! ${created} new items, ${addedStock} stock entries added`);
      qc.invalidateQueries({ queryKey: ["items"] });
      qc.invalidateQueries({ queryKey: ["purchases"] });
      qc.invalidateQueries({ queryKey: ["dashboard-stats"] });
      onClose();
    } catch (e: any) {
      toast.error(e?.message ?? "Failed to save items");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/50 backdrop-blur-sm p-4">
      <form onSubmit={save} className="w-full max-w-2xl rounded-2xl border bg-card p-6 shadow-2xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-semibold">Bulk add items</h2>
          <button type="button" onClick={onClose} className="rounded p-1 hover:bg-accent"><X className="h-4 w-4" /></button>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <Lbl t="Category">
            <select value={category} onChange={e => setCategory(e.target.value)} className="mt-1 block w-full rounded-lg border bg-background px-3 py-2 text-sm outline-none ring-ring/0 transition-all focus:ring-2">
              <option value="">— None —</option>
              {categories.map((c) => <option key={c.id} value={c.name}>{c.name}</option>)}
            </select>
          </Lbl>
          <div>
            <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Category (new)</span>
            <div className="mt-1 flex gap-2">
              <input value={newCat} onChange={e => setNewCat(e.target.value)} placeholder="Create new" className="flex-1 rounded-lg border bg-background px-3 py-2 text-sm outline-none ring-ring/0 transition-all focus:ring-2" />
              <button type="button" onClick={addCategory} className="rounded-md border px-3 text-sm">Add</button>
            </div>
          </div>
        </div>

        <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_120px]">
          <div>
            <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Unit</span>
            <div className="relative mt-1 flex gap-2">
              <div className="relative flex-1">
                <input
                  value={unitSearch || unit}
                  onFocus={() => setUnitOpen(true)}
                  onChange={(e) => { setUnitSearch(e.target.value); setUnit(""); setUnitOpen(true); }}
                  onBlur={() => setTimeout(() => setUnitOpen(false), 150)}
                  placeholder="Search unit…"
                  className="!mt-0 block w-full rounded-lg border bg-background px-3 py-2 text-sm outline-none ring-ring/0 transition-all focus:ring-2"
                />
                {unitOpen && filteredUnits.length > 0 && (
                  <ul className="absolute z-30 mt-1 max-h-48 w-full overflow-y-auto rounded-md border bg-card shadow-lg">
                    {filteredUnits.map((u) => (
                      <li key={u.id}>
                        <button
                          type="button"
                          onMouseDown={(e) => { e.preventDefault(); setUnit(u.name); setUnitSearch(u.name); setUnitOpen(false); }}
                          className="block w-full px-3 py-1.5 text-left text-sm hover:bg-muted"
                        >{u.name}</button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <button type="button" onClick={() => setAddingUnit(v => !v)} title="Create new unit" className="rounded-md border px-2 text-sm"><Plus className="h-4 w-4" /></button>
            </div>
            {addingUnit && (
              <div className="mt-2 flex gap-2">
                <input value={newUnit} onChange={e => setNewUnit(e.target.value)} placeholder="New unit name" className="!mt-0 flex-1 rounded-lg border bg-background px-3 py-2 text-sm outline-none ring-ring/0 transition-all focus:ring-2" />
                <button type="button" onClick={addUnit} className="rounded-md border px-3 text-sm">Add</button>
              </div>
            )}
          </div>
          <Lbl t="Min stock">
            <input type="number" min={0} step="0.001" value={minQuantity} onChange={e => setMinQuantity(Number(e.target.value))} className="mt-1 block w-full rounded-lg border bg-background px-3 py-2 text-sm outline-none ring-ring/0 transition-all focus:ring-2" />
          </Lbl>
        </div>

        <div className="mt-3">
          <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Supplier</span>
          <div className="relative mt-1 flex gap-2">
            <div className="relative flex-1">
              <input
                value={supplierSearch || supplier}
                onFocus={() => setSupplierOpen(true)}
                onChange={(e) => { setSupplierSearch(e.target.value); setSupplier(""); setSupplierOpen(true); }}
                onBlur={() => setTimeout(() => setSupplierOpen(false), 150)}
                placeholder="Search supplier…"
                className="!mt-0 block w-full rounded-lg border bg-background px-3 py-2 text-sm outline-none ring-ring/0 transition-all focus:ring-2"
              />
              {supplierOpen && filteredSuppliers.length > 0 && (
                <ul className="absolute z-30 mt-1 max-h-48 w-full overflow-y-auto rounded-md border bg-card shadow-lg">
                  {filteredSuppliers.map((s) => (
                    <li key={s.id}>
                      <button
                        type="button"
                        onMouseDown={(e) => { e.preventDefault(); setSupplier(s.name); setSupplierSearch(s.name); setSupplierOpen(false); }}
                        className="block w-full px-3 py-1.5 text-left text-sm hover:bg-muted"
                      >{s.name}</button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <button type="button" onClick={() => setAddingSupplier(v => !v)} title="Create new supplier" className="rounded-md border px-2 text-sm"><Plus className="h-4 w-4" /></button>
          </div>
          {addingSupplier && (
            <div className="mt-2 flex gap-2">
              <input value={newSupplier} onChange={e => setNewSupplier(e.target.value)} placeholder="New supplier name" className="!mt-0 flex-1 rounded-lg border bg-background px-3 py-2 text-sm outline-none ring-ring/0 transition-all focus:ring-2" />
              <button type="button" onClick={addSupplier} className="rounded-md border px-3 text-sm">Add</button>
            </div>
          )}
        </div>

        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          <Lbl t="Bill number">
            <input value={billNumber} onChange={e => setBillNumber(e.target.value)} className="mt-1 block w-full rounded-lg border bg-background px-3 py-2 text-sm outline-none ring-ring/0 transition-all focus:ring-2" />
          </Lbl>
          <Lbl t="Log book number">
            <input type="number" min={0} value={logbookNumber} onChange={e => setLogbookNumber(e.target.value)} className="mt-1 block w-full rounded-lg border bg-background px-3 py-2 text-sm outline-none ring-ring/0 transition-all focus:ring-2" />
          </Lbl>
          <Lbl t="Manual date">
            <input type="date" value={manualDate} onChange={e => setManualDate(e.target.value)} className="mt-1 block w-full rounded-lg border bg-background px-3 py-2 text-sm outline-none ring-ring/0 transition-all focus:ring-2" />
          </Lbl>
        </div>

        <div className="mt-3">
          <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Bill upload (PDF, JPG, JPEG, PNG)</span>
          <label className="mt-1 flex cursor-pointer items-center gap-2 rounded-md border border-dashed bg-background px-3 py-2 text-sm text-muted-foreground hover:bg-accent/40">
            <Upload className="h-4 w-4" />
            <span>{billFile ? billFile.name : "Upload bill…"}</span>
            <input type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" className="hidden" onChange={e => setBillFile(e.target.files?.[0] ?? null)} />
          </label>
        </div>

        <div className="mt-5 border-t pt-4">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium">Items ({rows.length})</span>
            <button type="button" onClick={addRow} className="inline-flex items-center gap-1 rounded-md border px-3 py-1.5 text-sm text-primary hover:bg-accent/40">
              <Plus className="h-3.5 w-3.5" /> Add another item
            </button>
          </div>
          <div className="mt-3 space-y-2">
            {rows.map((row, idx) => (
              <div key={idx} className="flex items-end gap-2">
                <input
                  required
                  value={row.name}
                  onChange={e => updateRow(idx, "name", e.target.value)}
                  placeholder="Item name *"
                  className="flex-1 rounded-lg border bg-background px-3 py-2 text-sm outline-none ring-ring/0 transition-all focus:ring-2"
                />
                <input
                  type="number"
                  min={0}
                  step="0.001"
                  required
                  value={row.quantity}
                  onChange={e => updateRow(idx, "quantity", Number(e.target.value))}
                  placeholder="Qty"
                  className="w-24 rounded-lg border bg-background px-3 py-2 text-sm outline-none ring-ring/0 transition-all focus:ring-2"
                />
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  value={row.purchase_price}
                  onChange={e => updateRow(idx, "purchase_price", e.target.value)}
                  placeholder="Price"
                  className="w-28 rounded-lg border bg-background px-3 py-2 text-sm outline-none ring-ring/0 transition-all focus:ring-2"
                />
                {rows.length > 1 && (
                  <button type="button" onClick={() => removeRow(idx)} className="rounded-md border px-2 py-2 text-destructive hover:bg-destructive/10">
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>

        <button disabled={busy} className="mt-5 w-full rounded-md bg-primary py-2.5 font-medium text-primary-foreground disabled:opacity-60">
          {busy ? "Saving…" : `Save ${rows.filter(r => r.name.trim()).length} item(s)`}
        </button>
      </form>
    </div>
  );
}

function CategoriesDialog({ org, categories, onClose }: { org: string; categories: { id: string; name: string }[]; onClose: () => void }) {
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    const { error } = await (supabase as any).from("categories").insert({ name: name.trim(), org });
    setBusy(false);
    if (error) return toast.error(error.message);
    await logAudit("create_category", name.trim(), { name: name.trim() });
    setName("");
    qc.invalidateQueries({ queryKey: ["categories"] });
    toast.success("Added");
  }

  async function remove(id: string) {
    if (!confirm("Delete this category? Items keep their text label.")) return;
    const target = categories.find((c) => c.id === id);
    const { error } = await supabase.from("categories").delete().eq("id", id);
    if (error) return toast.error(error.message);
    await logAudit("delete_category", id, { name: target?.name });
    qc.invalidateQueries({ queryKey: ["categories"] });
    toast.success("Deleted");
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/50 backdrop-blur-sm p-4">
      <div className="w-full max-w-md rounded-2xl border bg-card p-6 shadow-2xl">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-semibold">Manage categories</h2>
          <button type="button" onClick={onClose} className="rounded p-1 hover:bg-accent"><X className="h-4 w-4" /></button>
        </div>
        <form onSubmit={add} className="mt-4 flex gap-2">
          <input value={name} onChange={e=>setName(e.target.value)} placeholder="New category name"
            className="flex-1 rounded-md border bg-background px-3 py-2 text-sm" />
          <button disabled={busy} className="rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground disabled:opacity-60">Add</button>
        </form>
        <ul className="mt-4 max-h-72 divide-y overflow-y-auto rounded-md border">
          {categories.length === 0 && <li className="p-4 text-center text-sm text-muted-foreground">No categories yet.</li>}
          {categories.map((c) => (
            <li key={c.id} className="flex items-center justify-between px-3 py-2 text-sm">
              <span>{c.name}</span>
              <button onClick={() => remove(c.id)} className="rounded p-1.5 text-destructive hover:bg-destructive/10"><Trash2 className="h-4 w-4" /></button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function Lbl({ t, children }: { t: string; children: React.ReactNode }) {
  return <label className="block"><span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{t}</span>{children}</label>;
}
