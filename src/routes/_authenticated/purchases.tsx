import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useOrg } from "@/lib/department";
import { useIsAdmin } from "@/lib/use-auth";
import { useMemo, useState } from "react";
import { Download, FileText, FileSpreadsheet, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { downloadCsv, downloadXls, downloadPdf } from "@/lib/exporters";
import { usePagination, PageSizeSelect, PaginationBar } from "@/lib/pagination";
import { logAudit } from "@/lib/audit";
import { PageSkeleton } from "@/components/ui/page-skeleton";

export const Route = createFileRoute("/_authenticated/purchases")({
  head: () => ({ meta: [{ title: "Purchases — AEMS Stock" }] }),
  pendingComponent: PageSkeleton,
  component: PurchasesPage,
});

function PurchasesPage() {
  const { current: org, meta } = useOrg();
  const { user } = Route.useRouteContext();
  const { data: isAdmin } = useIsAdmin(user?.id);
  const qc = useQueryClient();
  const [q, setQ] = useState("");
  const [itemId, setItemId] = useState("");
  const [supplierFilter, setSupplierFilter] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [exportOpen, setExportOpen] = useState(false);

  const { data: items = [] } = useQuery({
    queryKey: ["items", org],
    queryFn: async () => {
      const { data, error } = await supabase.from("items").select("id,name,category").eq("org", org).order("name");
      if (error) throw error;
      return data;
    },
  });

  const { data = [], isLoading } = useQuery({
    queryKey: ["purchases", org],
    queryFn: async () => {
      const { data, error } = await (supabase
        .from("purchases")
        .select(
          "id,dsr_number,quantity,unit,supplier,purchase_date,purchase_price,bill_number,bill_url,bill_name,remarks,created_at,item_id,items(name,category)",
        )
        .eq("org", org) as any)
        .order("purchase_date", { ascending: false })
        .order("created_at", { ascending: false })
        .limit(5000);
      if (error) throw error;
      return data as any[];
    },
  });

  const uniqueSuppliers = useMemo(
    () =>
      Array.from(
        new Set((data as any[]).map((p) => p.supplier).filter(Boolean)),
      ).sort() as string[],
    [data],
  );
  const uniqueCategories = useMemo(
    () =>
      Array.from(
        new Set((data as any[]).map((p) => p.items?.category).filter(Boolean)),
      ).sort() as string[],
    [data],
  );

  const filtered = useMemo(
    () =>
      (data as any[]).filter((p) => {
        if (itemId && p.item_id !== itemId) return false;
        if (supplierFilter && (p.supplier || "") !== supplierFilter) return false;
        if (categoryFilter && (p.items?.category || "") !== categoryFilter) return false;
        if (q) {
          const s = q.toLowerCase();
          if (
            !(p.items?.name || "").toLowerCase().includes(s) &&
            !(p.supplier || "").toLowerCase().includes(s) &&
            !(p.bill_number || "").toLowerCase().includes(s)
          )
            return false;
        }
        if (from && new Date(p.purchase_date) < new Date(from)) return false;
        if (to && new Date(p.purchase_date) > new Date(to)) return false;
        return true;
      }),
    [data, q, itemId, supplierFilter, categoryFilter, from, to],
  );

  const { page, setPage, pageSize, setPageSize, paged, total, totalPages } =
    usePagination(filtered, 50);

  async function openBill(path: string) {
    const { data, error } = await supabase.storage.from("bills").createSignedUrl(path, 600);
    if (error || !data) return toast.error(error?.message || "Could not open bill");
    window.open(data.signedUrl, "_blank", "noopener");
  }

  async function remove(p: any) {
    if (
      !confirm(
        `Delete this purchase?\n\n${p.items?.name || "Item"} · qty ${p.quantity} · ${p.purchase_date}\n\nThis will also remove the added stock from the item.`,
      )
    )
      return;
    const { error } = await supabase.from("purchases").delete().eq("id", p.id);
    if (error) return toast.error(error.message);
    if (p.bill_url) {
      await supabase.storage.from("bills").remove([p.bill_url]);
    }
    await logAudit("delete_purchase", p.id, { item_name: p.items?.name, qty: p.quantity, unit: p.unit, supplier: p.supplier, purchase_date: p.purchase_date });
    qc.invalidateQueries({ queryKey: ["purchases"] });
    qc.invalidateQueries({ queryKey: ["items"] });
    qc.invalidateQueries({ queryKey: ["dashboard-stats"] });
    toast.success("Purchase deleted");
  }

  function buildExport() {
    const headers = [
      "DSR #",
      "Date",
      "Item",
      "Category",
      "Quantity",
      "Unit",
      "Supplier",
      "Purchase price",
      "Bill number",
      "Remarks",
    ];
    const rows = filtered.map((p) => [
      p.dsr_number || "",
      p.purchase_date,
      p.items?.name || "",
      p.items?.category || "",
      p.quantity,
      p.unit || "",
      p.supplier || "",
      p.purchase_price ?? "",
      p.bill_number || "",
      p.remarks || "",
    ] as (string | number)[]);
    return { headers, rows };
  }

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold">Purchase history</h1>
          <p className="text-sm text-muted-foreground">
            Every stock-in entry with bill and supplier.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <PageSizeSelect value={pageSize} onChange={setPageSize} />
          <div className="relative">
            <button
              onClick={() => setExportOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg border bg-card px-3 py-2 text-sm transition-colors hover:bg-accent"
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
                    downloadCsv("purchases.csv", [headers, ...rows]);
                    setExportOpen(false);
                  }}
                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-muted"
                >
                  <FileSpreadsheet className="h-4 w-4" /> CSV
                </button>
                <button
                  onClick={() => {
                    const { headers, rows } = buildExport();
                    downloadXls("purchases.xls", [headers, ...rows]);
                    setExportOpen(false);
                  }}
                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-muted"
                >
                  <FileSpreadsheet className="h-4 w-4" /> Excel (.xls)
                </button>
                <button
                  onClick={async () => {
                    const { headers, rows } = buildExport();
                    await downloadPdf("purchases.pdf", "Purchases", headers, rows);
                    setExportOpen(false);
                  }}
                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-muted"
                >
                  <FileText className="h-4 w-4" /> PDF
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      <div className="grid gap-3 rounded-lg border bg-card p-4 sm:grid-cols-2 lg:grid-cols-6">
        <input
          placeholder="Search item / supplier / bill #"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          className="rounded border bg-background px-3 py-2 text-sm"
        />
        <select
          value={itemId}
          onChange={(e) => setItemId(e.target.value)}
          className="rounded border bg-background px-3 py-2 text-sm"
        >
          <option value="">All items</option>
          {(items as any[]).map((i) => (
            <option key={i.id} value={i.id}>
              {i.name}
            </option>
          ))}
        </select>
        <select
          value={supplierFilter}
          onChange={(e) => setSupplierFilter(e.target.value)}
          className="rounded border bg-background px-3 py-2 text-sm"
        >
          <option value="">All suppliers</option>
          {uniqueSuppliers.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="rounded border bg-background px-3 py-2 text-sm"
        >
          <option value="">All categories</option>
          {uniqueCategories.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <input
          type="date"
          value={from}
          onChange={(e) => setFrom(e.target.value)}
          className="rounded border bg-background px-3 py-2 text-sm"
        />
        <input
          type="date"
          value={to}
          onChange={(e) => setTo(e.target.value)}
          className="rounded border bg-background px-3 py-2 text-sm"
        />
      </div>

      <div className="overflow-x-auto rounded-lg border bg-card">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-left text-xs uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="px-3 py-2">DSR #</th>
              <th className="px-4 py-2">Date</th>
              <th className="px-3 py-2">Item</th>
              <th className="px-3 py-2">Category</th>
              <th className="px-3 py-2 text-right">Qty added</th>
              <th className="px-3 py-2">Unit</th>
              <th className="px-3 py-2">Supplier</th>
              <th className="px-3 py-2 text-right">Price</th>
              <th className="px-3 py-2">Bill #</th>
              <th className="px-3 py-2">Bill</th>
              <th className="px-3 py-2">Remarks</th>
              {isAdmin && <th className="px-3 py-2 w-12"></th>}
            </tr>
          </thead>
          <tbody>
            {isLoading && (
              <tr>
                <td colSpan={isAdmin ? 12 : 11} className="px-4 py-10 text-center text-muted-foreground">
                  Loading…
                </td>
              </tr>
            )}
            {!isLoading &&
              paged.map((p) => (
                <tr key={p.id} className="border-t">
                  <td className="px-3 py-2 font-mono text-xs">{p.dsr_number || "—"}</td>
                  <td className="px-4 py-2">{p.purchase_date}</td>
                  <td className="px-3 py-2 font-medium">{p.items?.name || "—"}</td>
                  <td className="px-3 py-2 text-muted-foreground">{p.items?.category || "—"}</td>
                  <td className="px-3 py-2 text-right">{p.quantity}</td>
                  <td className="px-3 py-2 text-muted-foreground">{p.unit || "—"}</td>
                  <td className="px-3 py-2 text-muted-foreground">{p.supplier || "—"}</td>
                  <td className="px-3 py-2 text-right">
                    {p.purchase_price != null ? `₹${Number(p.purchase_price).toFixed(2)}` : "—"}
                  </td>
                  <td className="px-3 py-2 font-mono text-xs">{p.bill_number || "—"}</td>
                  <td className="px-3 py-2">
                    {p.bill_url ? (
                      <button
                        onClick={() => openBill(p.bill_url)}
                        title="View bill"
                        className="inline-flex items-center gap-1 rounded p-1.5 text-primary hover:bg-primary/10"
                      >
                        <FileText className="h-4 w-4" />
                      </button>
                    ) : (
                      <span className="text-xs text-muted-foreground">—</span>
                    )}
                  </td>
                  <td className="px-3 py-2 text-muted-foreground">{p.remarks || "—"}</td>
                  {isAdmin && (
                    <td className="px-3 py-2">
                      <button
                        onClick={() => remove(p)}
                        title="Delete purchase"
                        className="rounded p-1.5 text-destructive hover:bg-destructive/10"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            {!isLoading && filtered.length === 0 && (
              <tr>
                <td colSpan={isAdmin ? 12 : 11} className="px-4 py-10 text-center text-muted-foreground">
                  No purchases yet.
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
    </div>
  );
}
