import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useOrg } from "@/lib/department";
import { Check, X, Inbox } from "lucide-react";
import { toast } from "sonner";
import { usePagination, PageSizeSelect, PaginationBar } from "@/lib/pagination";
import { logAudit } from "@/lib/audit";
import { PageSkeleton } from "@/components/ui/page-skeleton";

export const Route = createFileRoute("/_authenticated/requests")({
  head: () => ({ meta: [{ title: "Requests — AEMS Stock" }] }),
  pendingComponent: PageSkeleton,
  component: RequestsPage,
});

function RequestsPage() {
  const { current: org, meta } = useOrg();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { data = [] } = useQuery({
    queryKey: ["requests", org],
    refetchInterval: 60_000,
    staleTime: 30_000,
    placeholderData: (prev: any) => prev,
    queryFn: async () => {
      const { data, error } = await (supabase.from("material_requests")
        .select("*, items(name)").eq("org", org) as any)
        .order("created_at", { ascending: false });
      if (error) throw error; return data as any[];
    },
  });

  async function reject(id: string) {
    const target = data.find((r) => r.id === id);
    const { error } = await supabase.from("material_requests").update({ status: "rejected" }).eq("id", id);
    if (error) return toast.error(error.message);
    await logAudit("reject_request", id, { person_name: target?.person_name, item_name: target?.items?.name ?? target?.item_name_freeform, qty: target?.quantity });
    qc.invalidateQueries({ queryKey: ["requests"] });
    toast.success("Marked rejected");
  }

  const pending = data.filter((r) => r.status === "pending");
  const handled = data.filter((r) => r.status !== "pending");
  const { page, setPage, pageSize, setPageSize, paged, total, totalPages } =
    usePagination(handled, 50);


  return (
    <div className="space-y-6">
      <header>
        <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{meta.name}</div>
        <h1 className="font-display text-2xl font-semibold">Requests</h1>
        <p className="text-sm text-muted-foreground">Submissions from the public request form for {meta.short}.</p>
      </header>

      <section>
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground">Pending ({pending.length})</h2>
        {pending.length === 0 ? (
          <div className="rounded-lg border bg-card p-10 text-center text-muted-foreground">
            <Inbox className="mx-auto h-8 w-8 opacity-50" /><div className="mt-2">No pending requests.</div>
          </div>
        ) : (
          <div className="grid gap-3 lg:grid-cols-2">
            {pending.map((r) => (
              <div key={r.id} className="rounded-lg border bg-card p-4">
                <div className="flex items-start justify-between">
                  <div>
                    <div className="font-semibold">{r.person_name} <span className="text-xs font-normal text-muted-foreground">· {r.department || "—"}</span></div>
                    <div className="text-xs text-muted-foreground">{new Date(r.created_at).toLocaleString()}</div>
                  </div>
                  <span className="rounded bg-warning/20 px-2 py-0.5 text-xs text-warning-foreground">Pending</span>
                </div>
                <div className="mt-2 text-sm"><span className="text-muted-foreground">Material:</span> <span className="font-medium">{r.items?.name || r.item_name_freeform || "—"}</span> × {r.quantity}</div>
                {r.purpose && <div className="mt-1 text-sm"><span className="text-muted-foreground">Purpose:</span> {r.purpose}</div>}
                {r.description && <div className="mt-1 text-sm text-muted-foreground">{r.description}</div>}
                <div className="mt-3 flex gap-2">
                  <button onClick={() => navigate({ to: "/issue", search: { from_request: r.id } as any })}
                    className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-sm text-primary-foreground"><Check className="h-4 w-4" /> Issue now</button>
                  <button onClick={() => reject(r.id)} className="inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-sm"><X className="h-4 w-4" /> Reject</button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">Handled</h2>
          <PageSizeSelect value={pageSize} onChange={setPageSize} />
        </div>
        <div className="overflow-hidden rounded-lg border bg-card">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr><th className="px-4 py-2">Date</th><th className="px-3 py-2">Person</th><th className="px-3 py-2">Material</th><th className="px-3 py-2 text-right">Qty</th><th className="px-3 py-2">Status</th></tr>
            </thead>
            <tbody>
              {paged.map((r) => (
                <tr key={r.id} className="border-t">
                  <td className="px-4 py-2">{new Date(r.created_at).toLocaleString()}</td>
                  <td className="px-3 py-2">{r.person_name}</td>
                  <td className="px-3 py-2">{r.items?.name || r.item_name_freeform || "—"}</td>
                  <td className="px-3 py-2 text-right">{r.quantity}</td>
                  <td className="px-3 py-2">
                    <span className={`rounded px-2 py-0.5 text-xs ${r.status==="fulfilled" ? "bg-success/15 text-success" : "bg-muted text-muted-foreground"}`}>{r.status}</span>
                  </td>
                </tr>
              ))}
              {handled.length === 0 && <tr><td colSpan={5} className="px-4 py-8 text-center text-muted-foreground">Nothing yet.</td></tr>}
            </tbody>
          </table>
          <PaginationBar page={page} totalPages={totalPages} total={total} pageSize={pageSize} onPageChange={setPage} />
        </div>
      </section>
    </div>
  );
}
