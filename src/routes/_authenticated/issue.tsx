import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { IssueStickerDialog } from "@/components/IssueStickerDialog";
import type { StickerData } from "@/components/IssueSticker";
import { COLLEGE_LOGO_URL } from "@/lib/college";
import { useOrg, ORG_META } from "@/lib/department";
import { PageSkeleton } from "@/components/ui/page-skeleton";

export const Route = createFileRoute("/_authenticated/issue")({
  head: () => ({ meta: [{ title: "Issue material — AEMS Stock" }] }),
  pendingComponent: PageSkeleton,
  component: IssuePage,
});

function IssuePage() {
  const { user } = Route.useRouteContext();
  const { current: org, meta } = useOrg();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const params = new URLSearchParams(typeof window !== "undefined" ? window.location.search : "");
  const prefillReq = params.get("from_request");

  const { data: items = [] } = useQuery({
    queryKey: ["items", org],
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("items").select("id,name,unit,quantity,min_quantity").eq("org", org).order("name");
      if (error) throw error; return data as any[];
    },
  });

  const { data: prefill } = useQuery({
    queryKey: ["prefill-req", prefillReq],
    enabled: !!prefillReq,
    queryFn: async () => {
      const { data } = await (supabase as any).from("material_requests").select("*").eq("id", prefillReq!).maybeSingle();
      return data as any;
    },
  });

  const today = new Date().toISOString().slice(0, 10);
  const [f, setF] = useState({
    person_name: "", department: "", item_id: "", quantity: 1, purpose: "", description: "", indent_number: "", manual_date: today,
  });

  useEffect(() => {
    if (prefill) setF({
      person_name: prefill.person_name, department: prefill.department || "",
      item_id: prefill.item_id || "", quantity: prefill.quantity,
      purpose: prefill.purpose || "", description: prefill.description || "",
      indent_number: prefill.indent_number || "", manual_date: today,
    });
  }, [prefill]);

  const [busy, setBusy] = useState(false);
  const [sticker, setSticker] = useState<StickerData | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!f.item_id || !f.person_name.trim()) return toast.error("Person and material required");
    if (!f.indent_number.trim()) return toast.error("Indent book number is required");
    setBusy(true);

    const item = items.find((i: any) => i.id === f.item_id);
    const itemName = item?.name || "Item";

    const { data: txn, error } = await (supabase as any).from("transactions").insert({
      org,
      person_name: f.person_name.trim(),
      department: f.department.trim() || null,
      item_id: f.item_id,
      quantity: f.quantity,
      purpose: f.purpose.trim() || null,
      description: f.description.trim() || null,
      indent_number: f.indent_number.trim(),
      manual_date: f.manual_date || null,
      issued_by: user!.id,
      txn_number: "",
    }).select().single();
    if (error) { setBusy(false); return toast.error(error.message); }

    await (supabase as any).from("audit_log").insert({ org, user_id: user!.id, user_email: user!.email, action: "issue_material", target: txn.id, details: { qty: f.quantity, item_id: f.item_id, item_name: itemName, unit: item?.unit || null, person_name: f.person_name.trim(), indent_number: f.indent_number.trim() } });
    if (prefillReq) {
      await (supabase as any).from("material_requests").update({ status: "fulfilled", fulfilled_txn_id: txn.id }).eq("id", prefillReq);
      await (supabase as any).from("audit_log").insert({ org, user_id: user!.id, user_email: user!.email, action: "fulfill_request", target: prefillReq, details: { item_name: itemName, qty: f.quantity, person_name: f.person_name.trim() } });
    }

    // Compute issue sequence: cumulative units issued vs total purchased for this item.
    const [{ data: purchaseRows }, { data: txnRows }, { data: itemRow }, { data: prof }] = await Promise.all([
      (supabase.from("purchases").select("quantity").eq("org", org) as any).eq("item_id", f.item_id),
      (supabase.from("transactions").select("quantity").eq("org", org) as any).eq("item_id", f.item_id),
      (supabase.from("items").select("quantity").eq("org", org) as any).eq("id", f.item_id).maybeSingle(),
      supabase.from("profiles").select("full_name,email").eq("id", user!.id).maybeSingle(),
    ]);
    const totalPurchased = (purchaseRows || []).reduce((s: number, r: any) => s + (r.quantity || 0), 0);
    const totalIssued = (txnRows || []).reduce((s: number, r: any) => s + (r.quantity || 0), 0);
    const remaining = itemRow?.quantity ?? Math.max(0, totalPurchased - totalIssued);
    const sequenceTotal = totalPurchased > 0 ? totalPurchased : totalIssued + remaining;
    const issuedByName = prof?.full_name || prof?.email || user!.email || "—";

    qc.invalidateQueries();
    setBusy(false);
    toast.success(`Issued ${txn.txn_number}`);

    setSticker({
      collegeName: meta.name,
      collegeLogoUrl: COLLEGE_LOGO_URL,
      itemName,
      issuedTo: f.person_name.trim(),
      department: f.department.trim() || null,
      issueSequenceCurrent: totalIssued,
      issueSequenceTotal: sequenceTotal,
      quantityIssued: f.quantity,
      remainingQuantity: remaining,
      issueDate: f.manual_date ? new Date(f.manual_date + "T00:00:00").toLocaleDateString(undefined, { day: "2-digit", month: "short", year: "numeric" }) : new Date(txn.created_at).toLocaleDateString(undefined, { day: "2-digit", month: "short", year: "numeric" }),
      issuedBy: issuedByName,
      txnNumber: txn.txn_number,
    });
  }

  const current = items.find((i: any) => i.id === f.item_id);

  return (
    <div className="mx-auto max-w-2xl">
      <header className="mb-5">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{meta.name}</div>
        <h1 className="font-display text-2xl font-semibold">Issue material</h1>
        <p className="text-sm text-muted-foreground">Stock updates automatically. A printable sticker is generated for every issue.</p>
      </header>
      <form onSubmit={submit} className="grid gap-4 rounded-2xl border bg-card p-6 md:grid-cols-2">
        <L t="Person name *" full><Inp v={f.person_name} on={(v: string)=>setF({...f, person_name: v})} /></L>
        <L t="Department / Class"><Inp v={f.department} on={(v: string)=>setF({...f, department: v})} /></L>
        <L t="Indent Book Number *"><Inp v={f.indent_number} on={(v: string)=>setF({...f, indent_number: v})} /></L>
        <L t="Material *">
          <select required value={f.item_id} onChange={e=>setF({...f, item_id: e.target.value})} className="mt-1 block w-full rounded-lg border bg-background px-3 py-2 text-sm outline-none ring-ring/0 transition-all focus:ring-2">
            <option value="">Select…</option>
            {items.map((it: any) => <option key={it.id} value={it.id} disabled={it.quantity===0}>{it.name}{it.unit?` (${it.unit})`:""} — avail {it.quantity}</option>)}
          </select>
        </L>
        <L t={`Quantity ${current?.unit ? `(${current.unit}) `:""}* ${current ? `— max ${current.quantity}` : ""}`}>
          <Inp type="number" min={1} max={current?.quantity} v={f.quantity} on={(v: string)=>setF({...f, quantity: Math.max(1, Number(v)||1)})} />
        </L>
        <L t="Purpose"><Inp v={f.purpose} on={(v: string)=>setF({...f, purpose: v})} /></L>
        <L t="Description / Remarks" full><textarea rows={3} value={f.description} onChange={e=>setF({...f, description: e.target.value})} className="mt-1 block w-full rounded-lg border bg-background px-3 py-2 text-sm outline-none ring-ring/0 transition-all focus:ring-2 placeholder:text-muted-foreground/40" /></L>
        <L t="Manual date"><input type="date" value={f.manual_date} onChange={e=>setF({...f, manual_date: e.target.value})} className="mt-1 block w-full rounded-lg border bg-background px-3 py-2 text-sm outline-none ring-ring/0 transition-all focus:ring-2" /></L>
        <div className="md:col-span-2 flex items-center justify-between">
          <div className="text-xs text-muted-foreground">Issued by: <span className="font-medium text-foreground">{user?.email}</span></div>
          <button disabled={busy} className="rounded-lg bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-60">{busy ? "Saving…" : "Issue Material"}</button>
        </div>
      </form>

      {sticker && (
        <IssueStickerDialog
          data={sticker}
          onClose={() => {
            setSticker(null);
            navigate({ to: "/history" });
          }}
        />
      )}
    </div>
  );
}

function L({ t, full, children }: { t: string; full?: boolean; children: React.ReactNode }) {
  return <label className={`block ${full ? "md:col-span-2" : ""}`}><span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{t}</span>{children}</label>;
}
function Inp({ v, on, type = "text", min, max }: any) {
  return <input type={type} min={min} max={max} value={v} onChange={(e)=>on(e.target.value)} className="mt-1 block w-full rounded-lg border bg-background px-3 py-2 text-sm outline-none ring-ring/0 transition-all focus:ring-2 placeholder:text-muted-foreground/40" />;
}
