import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useOrg } from "@/lib/department";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Download, Printer, FileSpreadsheet, FileText, Trash2 } from "lucide-react";
import { IssueStickerDialog } from "@/components/IssueStickerDialog";
import type { StickerData } from "@/components/IssueSticker";
import { COLLEGE_NAME, COLLEGE_LOGO_URL } from "@/lib/college";
import { downloadCsv, downloadXls, downloadPdf } from "@/lib/exporters";
import { usePagination, PageSizeSelect, PaginationBar } from "@/lib/pagination";
import { PageSkeleton } from "@/components/ui/page-skeleton";

export const Route = createFileRoute("/_authenticated/history")({
  head: () => ({ meta: [{ title: "Issue History — AEMS Stock" }] }),
  pendingComponent: PageSkeleton,
  component: HistoryPage,
});

type Txn = {
  id: string;
  txn_number: string;
  person_name: string;
  department: string | null;
  quantity: number;
  purpose: string | null;
  description: string | null;
  created_at: string;
  manual_date: string | null;
  issued_by: string;
  item_id: string;
  indent_number: string | null;
  items?: { name: string } | null;
  profile?: { full_name?: string | null; email?: string | null } | null;
  sequenceCurrent: number;
  sequenceTotal: number;
  remaining: number;
};

function HistoryPage() {
  const { current: org, meta } = useOrg();
  const qc = useQueryClient();
  const [q, setQ] = useState("");
  const [dept, setDept] = useState("");
  const [itemId, setItemId] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [sticker, setSticker] = useState<StickerData | null>(null);
  const [exportOpen, setExportOpen] = useState(false);

  const { data: items = [] } = useQuery({
    queryKey: ["items", org],
    queryFn: async () => {
      const { data, error } = await supabase.from("items").select("id,name,quantity").eq("org", org).order("name");
      if (error) throw error;
      return data as any[];
    },
  });

  const { data = [], isLoading } = useQuery<Txn[]>({
    queryKey: ["txn-history-with-sequence", org],
    queryFn: async () => {
      const [{ data: txns, error }, { data: itemRows }] = await Promise.all([
        (supabase
          .from("transactions")
          .select(
            "id,txn_number,person_name,department,quantity,purpose,description,created_at,manual_date,issued_by,item_id,indent_number,items(name)",
          )
          .eq("org", org) as any)
          .order("created_at", { ascending: false })
          .limit(2000),
        supabase.from("items").select("id,quantity").eq("org", org),
      ]);
      if (error) throw error;

      // Current stock per item (source of truth — reflects purchases AND manual stock edits).
      const currentStockByItem = new Map<string, number>();
      for (const i of itemRows || []) {
        currentStockByItem.set((i as any).id, (i as any).quantity || 0);
      }

      // Oldest first to compute cumulative issued.
      const ascending = [...(txns as any[])].sort(
        (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime(),
      );

      // Final total issued per item across all transactions.
      const totalIssuedByItem = new Map<string, number>();
      for (const t of ascending) {
        const itemId = (t as any).item_id as string;
        totalIssuedByItem.set(itemId, (totalIssuedByItem.get(itemId) || 0) + ((t as any).quantity || 0));
      }

      // Walk again to assign per-txn sequence + remaining.
      // sequenceTotal mirrors issue.tsx: currentStock + totalIssuedAll (covers purchases + manual stock edits).
      const seqById = new Map<string, { current: number; total: number; remaining: number }>();
      const running = new Map<string, number>();
      for (const t of ascending) {
        const id = (t as any).id as string;
        const itemId = (t as any).item_id as string;
        const newRunning = (running.get(itemId) || 0) + ((t as any).quantity || 0);
        running.set(itemId, newRunning);
        const currentStock = currentStockByItem.get(itemId) || 0;
        const totalIssued = totalIssuedByItem.get(itemId) || newRunning;
        const total = currentStock + totalIssued;
        const remaining = Math.max(0, total - newRunning);
        seqById.set(id, { current: newRunning, total, remaining });
      }

      const ids = Array.from(new Set((txns as any[]).map((d) => d.issued_by).filter(Boolean)));
      let pmap = new Map<string, any>();
      if (ids.length) {
        const { data: profs } = await supabase
          .from("profiles")
          .select("id,full_name,email")
          .in("id", ids);
        pmap = new Map((profs || []).map((p: any) => [p.id, p]));
      }

      return (txns as any[]).map((d) => {
        const s = seqById.get(d.id) || { current: d.quantity, total: d.quantity, remaining: 0 };
        return {
          ...d,
          profile: pmap.get(d.issued_by),
          sequenceCurrent: s.current,
          sequenceTotal: s.total,
          remaining: s.remaining,
        } as Txn;
      });
    },
  });


  const filtered = useMemo(
    () =>
      data.filter((t) => {
        if (q) {
          const s = q.toLowerCase();
          if (
            !t.person_name.toLowerCase().includes(s) &&
            !(t.items?.name || "").toLowerCase().includes(s)
          )
            return false;
        }
        if (itemId && t.item_id !== itemId) return false;
        if (dept && !(t.department || "").toLowerCase().includes(dept.toLowerCase())) return false;
        if (from && new Date(t.manual_date || t.created_at) < new Date(from)) return false;
        if (to && new Date(t.manual_date || t.created_at) > new Date(to + "T23:59:59")) return false;
        return true;
      }),
    [data, q, dept, itemId, from, to],
  );

  const { page, setPage, pageSize, setPageSize, paged, total, totalPages } =
    usePagination(filtered, 50);

  const exportRows = () => {
    const headers = [
      "TXN",
      "Indent No.",
      "Issue Sequence",
      "Date",
      "Person",
      "Department",
      "Material",
      "Qty Issued",
      "Remaining Qty",
      "Purpose",
      "Issued By",
      "Entry User",
    ];
    const rows = filtered.map((t) => {
      const who = t.profile?.full_name || t.profile?.email || "—";
      return [
        t.txn_number,
        t.indent_number || "",
        `${Math.max(1, t.sequenceCurrent - t.quantity + 1)}-${t.sequenceCurrent} of ${t.sequenceTotal}`,
        t.manual_date || new Date(t.created_at).toLocaleString(),
        t.person_name,
        t.department || "",
        t.items?.name || "",
        t.quantity,
        t.remaining,
        t.purpose || "",
        who,
        who,
      ] as (string | number)[];
    });
    return { headers, rows };
  };

  async function deleteTxn(t: Txn) {
    if (!confirm(`Delete transaction ${t.txn_number}? This will restore ${t.quantity} unit(s) back to stock.`)) return;
    const { error } = await (supabase as any).rpc("delete_transaction", { _txn_id: t.id });
    if (error) return toast.error(error.message);
    toast.success("Entry deleted, stock restored");
    qc.invalidateQueries({ queryKey: ["txn-history-with-sequence"] });
    qc.invalidateQueries({ queryKey: ["items"] });
  }

  function reprint(t: Txn) {
    setSticker({
      collegeName: COLLEGE_NAME,
      collegeLogoUrl: COLLEGE_LOGO_URL,
      itemName: t.items?.name || "—",
      issuedTo: t.person_name,
      department: t.department,
      issueSequenceCurrent: t.sequenceCurrent,
      issueSequenceTotal: t.sequenceTotal,
      quantityIssued: t.quantity,
      remainingQuantity: t.remaining,
      issueDate: t.manual_date
        ? new Date(t.manual_date + "T00:00:00").toLocaleDateString(undefined, { day: "2-digit", month: "short", year: "numeric" })
        : new Date(t.created_at).toLocaleDateString(undefined, { day: "2-digit", month: "short", year: "numeric" }),
      issuedBy: t.profile?.full_name || t.profile?.email || "—",
      txnNumber: t.txn_number,
    });
  }

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold">Issue History</h1>
          <p className="text-sm text-muted-foreground">
            All issued materials with sequence and remaining quantity.
          </p>
        </div>
        <div className="flex items-center gap-2">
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
                  const { headers, rows } = exportRows();
                  downloadCsv("issue-history.csv", [headers, ...rows]);
                  setExportOpen(false);
                }}
                className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-muted"
              >
                <FileSpreadsheet className="h-4 w-4" /> CSV
              </button>
              <button
                onClick={() => {
                  const { headers, rows } = exportRows();
                  downloadXls("issue-history.xls", [headers, ...rows]);
                  setExportOpen(false);
                }}
                className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-muted"
              >
                <FileSpreadsheet className="h-4 w-4" /> Excel (.xls)
              </button>
              <button
                onClick={async () => {
                  const { headers, rows } = exportRows();
                  await downloadPdf("issue-history.pdf", "Issue History", headers, rows);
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

      <div className="grid gap-3 rounded-lg border bg-card p-4 sm:grid-cols-2 lg:grid-cols-5">
        <input
          placeholder="Search person or material"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          className="rounded border bg-background px-3 py-2 text-sm"
        />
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
          placeholder="Department / class"
          value={dept}
          onChange={(e) => setDept(e.target.value)}
          className="rounded border bg-background px-3 py-2 text-sm"
        />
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
              <th className="px-3 py-2">Sequence</th>
              <th className="px-3 py-2">Indent No.</th>
              <th className="px-3 py-2">Item</th>
              <th className="px-3 py-2">Issued To</th>
              <th className="px-3 py-2">Department</th>
              <th className="px-3 py-2 text-right">Qty Issued</th>
              <th className="px-3 py-2 text-right">Remaining</th>
              <th className="px-3 py-2">Date</th>
              <th className="px-3 py-2"></th>
              <th className="px-3 py-2">Entry User</th>
            </tr>
          </thead>
          <tbody>
            {isLoading && (
              <tr>
                <td colSpan={10} className="px-4 py-10 text-center text-muted-foreground">
                  Loading…
                </td>
              </tr>
            )}
            {!isLoading &&
              paged.map((t) => {
                const who = t.profile?.full_name || t.profile?.email || "—";
                return (
                  <tr key={t.id} className="border-t">
                    <td className="px-3 py-2 font-mono text-xs font-semibold">
                      {Math.max(1, t.sequenceCurrent - t.quantity + 1)}
                      <span className="text-muted-foreground">–</span>
                      {t.sequenceCurrent}{" "}
                      <span className="text-muted-foreground">of</span> {t.sequenceTotal}
                    </td>
                    <td className="px-3 py-2 font-medium">{t.indent_number || "—"}</td>
                    <td className="px-3 py-2">{t.items?.name || "—"}</td>
                    <td className="px-3 py-2">{t.person_name}</td>
                    <td className="px-3 py-2 text-muted-foreground">{t.department || "—"}</td>
                    <td className="px-3 py-2 text-right">{t.quantity}</td>
                    <td className="px-3 py-2 text-right">{t.remaining}</td>
                    <td className="px-3 py-2">{t.manual_date ? new Date(t.manual_date + "T00:00:00").toLocaleDateString() : new Date(t.created_at).toLocaleDateString()}</td>
                    <td className="px-3 py-2 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          onClick={() => reprint(t)}
                          className="inline-flex items-center gap-1 rounded border bg-background px-2 py-1 text-xs hover:bg-muted"
                          title="Reprint sticker"
                        >
                          <Printer className="h-3 w-3" /> Sticker
                        </button>
                        <button
                          onClick={() => deleteTxn(t)}
                          className="inline-flex items-center gap-1 rounded border bg-background px-2 py-1 text-xs text-red-600 hover:bg-red-50"
                          title="Delete entry (restores stock)"
                        >
                          <Trash2 className="h-3 w-3" /> Delete
                        </button>
                      </div>
                    </td>
                    <td className="px-3 py-2 font-medium">{who}</td>
                  </tr>
                );
              })}
            {!isLoading && filtered.length === 0 && (
              <tr>
                <td colSpan={10} className="px-4 py-10 text-center text-muted-foreground">
                  No matches.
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

      {sticker && <IssueStickerDialog data={sticker} onClose={() => setSticker(null)} />}
    </div>
  );
}

// Re-export so existing imports `from "./history"` keep working.
export { downloadCsv } from "@/lib/exporters";
