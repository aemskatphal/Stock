import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { useOrg } from "@/lib/department";
import { Undo2, Search } from "lucide-react";
import { usePagination, PageSizeSelect, PaginationBar } from "@/lib/pagination";
import { PageSkeleton } from "@/components/ui/page-skeleton";

export const Route = createFileRoute("/_authenticated/returns")({
  head: () => ({ meta: [{ title: "Return material — AEMS Stock" }] }),
  pendingComponent: PageSkeleton,
  component: ReturnsPage,
});

type IssuedRow = {
  id: string;
  txn_number: string;
  person_name: string;
  department: string | null;
  quantity: number;
  created_at: string;
  item_id: string;
  items?: { name: string; unit: string | null } | null;
  already_returned: number;
  remaining_returnable: number;
};

function ReturnsPage() {
  const { user } = Route.useRouteContext();
  const { current: org, meta } = useOrg();
  const qc = useQueryClient();

  const [selectedId, setSelectedId] = useState<string>("");
  const [qty, setQty] = useState<number>(1);
  const [note, setNote] = useState<string>("");
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);

  const { data: rows = [], isLoading } = useQuery<IssuedRow[]>({
    queryKey: ["returnable-issues", org],
    queryFn: async () => {
      const [{ data: txns, error }, { data: rets }] = await Promise.all([
        (supabase
          .from("transactions")
          .select(
            "id,txn_number,person_name,department,quantity,created_at,item_id,items(name,unit)",
          )
          .eq("org", org) as any)
          .order("created_at", { ascending: false })
          .limit(500),
        (supabase.from("returns" as any).select("txn_id,quantity").eq("org", org) as any),
      ]);
      if (error) throw error;

      const returnedByTxn = new Map<string, number>();
      for (const r of (rets as any[]) || []) {
        returnedByTxn.set(r.txn_id, (returnedByTxn.get(r.txn_id) || 0) + (r.quantity || 0));
      }

      return ((txns as any[]) || []).map((t) => {
        const already = returnedByTxn.get(t.id) || 0;
        return {
          ...t,
          already_returned: already,
          remaining_returnable: Math.max(0, (t.quantity || 0) - already),
        } as IssuedRow;
      });
    },
  });

  // Recent returns list for the current org.
  const { data: recentReturns = [] } = useQuery({
    queryKey: ["recent-returns", org],
    queryFn: async () => {
      const { data, error } = await (supabase
        .from("returns" as any)
        .select(
          "id,return_number,quantity,note,created_at,txn_id,item_id,items(name,unit),transactions(txn_number,person_name)",
        )
        .eq("org", org) as any)
        .order("created_at", { ascending: false })
        .limit(30);
      if (error) throw error;
      return (data as any[]) || [];
    },
  });

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return rows;
    return rows.filter((r) => {
      return (
        r.txn_number.toLowerCase().includes(s) ||
        r.person_name.toLowerCase().includes(s) ||
        (r.items?.name || "").toLowerCase().includes(s) ||
        (r.department || "").toLowerCase().includes(s)
      );
    });
  }, [rows, q]);

  const selected = rows.find((r) => r.id === selectedId) || null;
  const { page, setPage, pageSize, setPageSize, paged, total, totalPages } =
    usePagination(filtered, 50);

  async function saveReturn(e: React.FormEvent) {
    e.preventDefault();
    if (!selected) return toast.error("Select an issued item first");
    if (!qty || qty <= 0) return toast.error("Enter a valid return quantity");
    if (qty > selected.remaining_returnable) {
      return toast.error(
        `Return quantity exceeds returnable amount (${selected.remaining_returnable} left)`,
      );
    }
    setBusy(true);
    const { data, error } = await (supabase.from("returns" as any).insert({
      org,
      txn_id: selected.id,
      item_id: selected.item_id,
      quantity: qty,
      note: note.trim() || null,
      returned_by: user!.id,
      return_number: "",
    } as any).select().single() as any);
    if (error) {
      setBusy(false);
      return toast.error(error.message);
    }

    await (supabase.from("audit_log").insert({
      org,
      user_id: user!.id,
      user_email: user!.email,
      action: "return_material",
      target: (data as any)?.id ?? null,
      details: {
        qty,
        txn_id: selected.id,
        txn_number: selected.txn_number,
        item_id: selected.item_id,
        item_name: selected.items?.name || null,
        person_name: selected.person_name,
      },
    }) as any);

    qc.invalidateQueries();
    setBusy(false);
    setSelectedId("");
    setQty(1);
    setNote("");
    toast.success(`Returned ${qty} ${selected.items?.unit || ""} to stock`);
  }

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold">Return material</h1>
          <p className="text-sm text-muted-foreground">
            Reverse an issued item and add the quantity back to available stock.
          </p>
        </div>
        <div
          className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold"
          style={{ borderColor: meta.accent, color: meta.accent }}
        >
          <span>{meta.emoji}</span> {meta.short}
        </div>
      </header>

      <div className="grid gap-5 lg:grid-cols-[1fr_380px]">
        {/* Left: pick an issued transaction */}
        <section className="space-y-3 rounded-lg border bg-card p-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-semibold">Select issued item from history</h2>
            <div className="flex items-center gap-2">
              <PageSizeSelect value={pageSize} onChange={setPageSize} />
              <div className="relative">
                <Search className="pointer-events-none absolute left-2 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="Search TXN, person, item…"
                  className="h-9 w-64 rounded-md border bg-background pl-8 pr-2 text-sm"
                />
              </div>
            </div>
          </div>

          <div className="max-h-[560px] overflow-auto rounded-md border">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-muted/60 text-left text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-3 py-2">Pick</th>
                  <th className="px-3 py-2">TXN</th>
                  <th className="px-3 py-2">Date</th>
                  <th className="px-3 py-2">Item</th>
                  <th className="px-3 py-2">Issued to</th>
                  <th className="px-3 py-2 text-right">Issued</th>
                  <th className="px-3 py-2 text-right">Returned</th>
                  <th className="px-3 py-2 text-right">Returnable</th>
                </tr>
              </thead>
              <tbody>
                {isLoading && (
                  <tr>
                    <td colSpan={8} className="px-3 py-6 text-center text-muted-foreground">
                      Loading…
                    </td>
                  </tr>
                )}
                {!isLoading && filtered.length === 0 && (
                  <tr>
                    <td colSpan={8} className="px-3 py-6 text-center text-muted-foreground">
                      No issued transactions found.
                    </td>
                  </tr>
                )}
                {paged.map((r) => {
                  const disabled = r.remaining_returnable <= 0;
                  const active = r.id === selectedId;
                  return (
                    <tr
                      key={r.id}
                      className={`border-t ${active ? "bg-primary/5" : ""} ${
                        disabled ? "opacity-50" : "hover:bg-muted/50 cursor-pointer"
                      }`}
                      onClick={() => {
                        if (disabled) return;
                        setSelectedId(r.id);
                        setQty(Math.min(1, r.remaining_returnable) || 1);
                      }}
                    >
                      <td className="px-3 py-2">
                        <input
                          type="radio"
                          name="pick"
                          checked={active}
                          readOnly
                          disabled={disabled}
                        />
                      </td>
                      <td className="px-3 py-2 font-mono text-xs">{r.txn_number}</td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        {new Date(r.created_at).toLocaleDateString()}
                      </td>
                      <td className="px-3 py-2">{r.items?.name || "—"}</td>
                      <td className="px-3 py-2">
                        {r.person_name}
                        {r.department ? (
                          <span className="ml-1 text-xs text-muted-foreground">
                            · {r.department}
                          </span>
                        ) : null}
                      </td>
                      <td className="px-3 py-2 text-right">{r.quantity}</td>
                      <td className="px-3 py-2 text-right">{r.already_returned}</td>
                      <td className="px-3 py-2 text-right font-semibold">
                        {r.remaining_returnable}
                      </td>
                    </tr>
                  );
                })}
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
        </section>


        {/* Right: return form */}
        <aside className="space-y-3">
          <form
            onSubmit={saveReturn}
            className="space-y-3 rounded-lg border bg-card p-4"
          >
            <h2 className="font-semibold">Return details</h2>

            <div className="rounded-md border bg-muted/30 p-3 text-sm">
              <div className="flex justify-between gap-3">
                <span className="text-muted-foreground">Item</span>
                <span className="font-medium">
                  {selected?.items?.name || "—"}
                  {selected?.items?.unit ? (
                    <span className="ml-1 text-xs text-muted-foreground">
                      ({selected.items.unit})
                    </span>
                  ) : null}
                </span>
              </div>
              <div className="mt-1 flex justify-between gap-3">
                <span className="text-muted-foreground">Issued quantity</span>
                <span className="font-medium">{selected?.quantity ?? "—"}</span>
              </div>
              <div className="mt-1 flex justify-between gap-3">
                <span className="text-muted-foreground">Issued to</span>
                <span className="font-medium">{selected?.person_name || "—"}</span>
              </div>
              <div className="mt-1 flex justify-between gap-3">
                <span className="text-muted-foreground">Already returned</span>
                <span className="font-medium">{selected?.already_returned ?? 0}</span>
              </div>
              <div className="mt-1 flex justify-between gap-3">
                <span className="text-muted-foreground">Returnable</span>
                <span className="font-semibold">
                  {selected?.remaining_returnable ?? 0}
                </span>
              </div>
            </div>

            <label className="block text-sm">
              <span className="mb-1 block font-medium">Return quantity</span>
              <input
                type="number"
                min={1}
                max={selected?.remaining_returnable || undefined}
                value={qty}
                onChange={(e) => setQty(Number(e.target.value))}
                className="h-9 w-full rounded-md border bg-background px-2"
                disabled={!selected}
                required
              />
            </label>

            <label className="block text-sm">
              <span className="mb-1 block font-medium">Note (optional)</span>
              <textarea
                value={note}
                onChange={(e) => setNote(e.target.value)}
                className="min-h-[70px] w-full rounded-md border bg-background p-2"
                placeholder="Reason / condition of returned items…"
                disabled={!selected}
              />
            </label>

            <button
              type="submit"
              disabled={busy || !selected || (selected?.remaining_returnable ?? 0) <= 0}
              className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50"
            >
              <Undo2 className="h-4 w-4" />
              {busy ? "Saving…" : "Save Return"}
            </button>

            {selected && (
              <p className="text-xs text-muted-foreground">
                Saving will add <b>{qty || 0}</b> back to available stock of{" "}
                <b>{selected.items?.name}</b>.
              </p>
            )}
          </form>

          <div className="rounded-lg border bg-card p-4">
            <h2 className="font-semibold">Recent returns</h2>
            <ul className="mt-2 divide-y text-sm">
              {recentReturns.length === 0 && (
                <li className="py-3 text-center text-muted-foreground">
                  No returns yet.
                </li>
              )}
              {recentReturns.map((r: any) => (
                <li key={r.id} className="py-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs">{r.return_number}</span>
                    <span className="text-xs text-muted-foreground">
                      {new Date(r.created_at).toLocaleDateString()}
                    </span>
                  </div>
                  <div className="text-sm">
                    <b>{r.quantity}</b> {r.items?.unit || ""} · {r.items?.name || "—"}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    from {r.transactions?.person_name || "—"} · TXN{" "}
                    {r.transactions?.txn_number || "—"}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </aside>
      </div>
    </div>
  );
}
