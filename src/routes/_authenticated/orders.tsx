import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useOrg } from "@/lib/department";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Trash2, Plus, Check } from "lucide-react";
import { usePagination, PageSizeSelect, PaginationBar } from "@/lib/pagination";
import { logAudit } from "@/lib/audit";
import { PageSkeleton } from "@/components/ui/page-skeleton";

export const Route = createFileRoute("/_authenticated/orders")({
  head: () => ({ meta: [{ title: "Order Stock — AEMS Stock" }] }),
  pendingComponent: PageSkeleton,
  component: OrdersPage,
});

type OrderRow = {
  id: string;
  org: string;
  item_name: string;
  category: string | null;
  quantity: number;
  order_date: string;
  supplier: string | null;
  budget_price: number | null;
  status: string;
  notes: string | null;
  created_at: string;
};

function todayIso() { return new Date().toISOString().slice(0, 10); }

function OrdersPage() {
  const { current: org, meta } = useOrg();
  const qc = useQueryClient();
  const [q, setQ] = useState("");

  const [f, setF] = useState({
    item_name: "",
    category: "",
    quantity: 1,
    order_date: todayIso(),
    supplier: "",
    budget_price: "" as string,
    notes: "",
  });

  const { data: categories = [] } = useQuery({
    queryKey: ["categories", org],
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("categories").select("name").eq("org", org).order("name");
      if (error) throw error;
      return (data as any[]).map((r) => r.name as string);
    },
  });

  const { data = [], isLoading } = useQuery<OrderRow[]>({
    queryKey: ["orders", org],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("orders")
        .select("*")
        .eq("org", org)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as OrderRow[];
    },
  });

  const filtered = useMemo(
    () =>
      data.filter((r) => {
        if (!q) return true;
        const s = q.toLowerCase();
        return (
          r.item_name.toLowerCase().includes(s) ||
          (r.category || "").toLowerCase().includes(s) ||
          (r.supplier || "").toLowerCase().includes(s)
        );
      }),
    [data, q],
  );

  const { page, setPage, pageSize, setPageSize, paged, total, totalPages } = usePagination(filtered, 50);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!f.item_name.trim()) return toast.error("Item name is required");
    if (!f.quantity || f.quantity <= 0) return toast.error("Quantity must be > 0");
    const payload: any = {
      org,
      item_name: f.item_name.trim(),
      category: f.category || null,
      quantity: Number(f.quantity),
      order_date: f.order_date,
      supplier: f.supplier || null,
      budget_price: f.budget_price === "" ? null : Number(f.budget_price),
      notes: f.notes || null,
    };
    const { error } = await (supabase as any).from("orders").insert(payload);
    if (error) return toast.error(error.message);
    await logAudit("create_order", payload.item_name, { item_name: payload.item_name, qty: payload.quantity, supplier: payload.supplier });
    toast.success("Order added");
    setF({ item_name: "", category: "", quantity: 1, order_date: todayIso(), supplier: "", budget_price: "", notes: "" });
    qc.invalidateQueries({ queryKey: ["orders"] });
    qc.invalidateQueries({ queryKey: ["ay-orders-tbl"] });
  }

  async function del(id: string) {
    if (!confirm("Delete this order?")) return;
    const target = (data as any[]).find((r) => r.id === id);
    const { error } = await (supabase as any).from("orders").delete().eq("id", id);
    if (error) return toast.error(error.message);
    await logAudit("delete_order", id, { item_name: target?.item_name, qty: target?.quantity });
    toast.success("Order removed");
    qc.invalidateQueries({ queryKey: ["orders"] });
    qc.invalidateQueries({ queryKey: ["ay-orders-tbl"] });
  }

  async function markReceived(id: string) {
    const target = (data as any[]).find((r) => r.id === id);
    const { error } = await (supabase as any).from("orders").update({ status: "received" }).eq("id", id);
    if (error) return toast.error(error.message);
    await logAudit("receive_order", id, { item_name: target?.item_name, qty: target?.quantity });
    toast.success("Marked received");
    qc.invalidateQueries({ queryKey: ["orders"] });
    qc.invalidateQueries({ queryKey: ["ay-orders-tbl"] });
  }

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold">Order Stock</h1>
          <p className="text-sm text-muted-foreground">
            Items required but not currently in stock — track what needs to be purchased for {meta.short}.
          </p>
        </div>
      </header>

      <form onSubmit={submit} className="grid gap-3 rounded-lg border bg-card p-4 sm:grid-cols-2 lg:grid-cols-3">
        <label className="block text-sm">
          <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Item name *</span>
          <input value={f.item_name} onChange={(e) => setF({ ...f, item_name: e.target.value })}
            className="mt-1 block w-full rounded border bg-background px-3 py-2 text-sm" required />
        </label>
        <label className="block text-sm">
          <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Category</span>
          <input list="order-categories" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}
            className="mt-1 block w-full rounded border bg-background px-3 py-2 text-sm" placeholder="e.g. Books" />
          <datalist id="order-categories">
            {categories.map((c) => <option key={c} value={c} />)}
          </datalist>
        </label>
        <label className="block text-sm">
          <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Quantity *</span>
          <input type="number" min={1} value={f.quantity}
            onChange={(e) => setF({ ...f, quantity: Number(e.target.value) })}
            className="mt-1 block w-full rounded border bg-background px-3 py-2 text-sm" required />
        </label>
        <label className="block text-sm">
          <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Date</span>
          <input type="date" value={f.order_date}
            onChange={(e) => setF({ ...f, order_date: e.target.value })}
            className="mt-1 block w-full rounded border bg-background px-3 py-2 text-sm" />
        </label>
        <label className="block text-sm">
          <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Supplier</span>
          <input value={f.supplier} onChange={(e) => setF({ ...f, supplier: e.target.value })}
            className="mt-1 block w-full rounded border bg-background px-3 py-2 text-sm" />
        </label>
        <label className="block text-sm">
          <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Budget price (₹)</span>
          <input type="number" step="0.01" min={0} value={f.budget_price}
            onChange={(e) => setF({ ...f, budget_price: e.target.value })}
            className="mt-1 block w-full rounded border bg-background px-3 py-2 text-sm" placeholder="Total budget" />
        </label>
        <label className="block text-sm sm:col-span-2 lg:col-span-3">
          <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Notes</span>
          <input value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })}
            className="mt-1 block w-full rounded border bg-background px-3 py-2 text-sm" />
        </label>
        <div className="sm:col-span-2 lg:col-span-3 flex justify-end">
          <button type="submit" className="inline-flex items-center gap-1.5 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90">
            <Plus className="h-4 w-4" /> Save Order
          </button>
        </div>
      </form>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <input
          placeholder="Search item, category, supplier"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          className="w-full max-w-sm rounded border bg-background px-3 py-2 text-sm"
        />
        <PageSizeSelect value={pageSize} onChange={setPageSize} />
      </div>

      <div className="overflow-x-auto rounded-lg border bg-card">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-left text-xs uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="px-3 py-2">Date</th>
              <th className="px-3 py-2">Item</th>
              <th className="px-3 py-2">Category</th>
              <th className="px-3 py-2 text-right">Quantity</th>
              <th className="px-3 py-2">Supplier</th>
              <th className="px-3 py-2 text-right">Budget (₹)</th>
              <th className="px-3 py-2">Status</th>
              <th className="px-3 py-2"></th>
            </tr>
          </thead>
          <tbody>
            {isLoading && (
              <tr><td colSpan={8} className="px-4 py-10 text-center text-muted-foreground">Loading…</td></tr>
            )}
            {!isLoading && paged.map((r) => (
              <tr key={r.id} className="border-t">
                <td className="px-3 py-2">{new Date(r.order_date).toLocaleDateString()}</td>
                <td className="px-3 py-2 font-medium">{r.item_name}</td>
                <td className="px-3 py-2 text-muted-foreground">{r.category || "—"}</td>
                <td className="px-3 py-2 text-right">{r.quantity}</td>
                <td className="px-3 py-2 text-muted-foreground">{r.supplier || "—"}</td>
                <td className="px-3 py-2 text-right">{r.budget_price != null ? Number(r.budget_price).toFixed(2) : "—"}</td>
                <td className="px-3 py-2">
                  <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${r.status === "received" ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700"}`}>
                    {r.status}
                  </span>
                </td>
                <td className="px-3 py-2 text-right">
                  <div className="inline-flex items-center gap-1">
                    {r.status !== "received" && (
                      <button onClick={() => markReceived(r.id)}
                        className="inline-flex items-center gap-1 rounded border bg-background px-2 py-1 text-xs hover:bg-muted"
                        title="Mark as received">
                        <Check className="h-3 w-3" /> Received
                      </button>
                    )}
                    <button onClick={() => del(r.id)}
                      className="inline-flex items-center gap-1 rounded border bg-background px-2 py-1 text-xs text-red-600 hover:bg-red-50"
                      title="Delete">
                      <Trash2 className="h-3 w-3" /> Delete
                    </button>
                  </div>
                </td>
              </tr>
            ))}
            {!isLoading && filtered.length === 0 && (
              <tr><td colSpan={8} className="px-4 py-10 text-center text-muted-foreground">No pending orders.</td></tr>
            )}
          </tbody>
        </table>
        <PaginationBar page={page} totalPages={totalPages} total={total} pageSize={pageSize} onPageChange={setPage} />
      </div>
    </div>
  );
}
