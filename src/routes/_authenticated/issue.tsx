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
import { Minus, Plus, Trash2 } from "lucide-react";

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
      const { data, error } = await (supabase as any)
        .from("items")
        .select("id,name,unit,quantity,min_quantity")
        .eq("org", org)
        .order("name");
      if (error) throw error;
      return data as any[];
    },
  });

  const { data: prefill } = useQuery({
    queryKey: ["prefill-req", prefillReq],
    enabled: !!prefillReq,
    queryFn: async () => {
      const { data } = await (supabase as any)
        .from("material_requests")
        .select("*")
        .eq("id", prefillReq!)
        .maybeSingle();
      return data as any;
    },
  });

  const today = new Date().toISOString().slice(0, 10);
  const [mode, setMode] = useState<"single" | "bulk">("single");
  const [f, setF] = useState({
    person_name: "",
    department: "",
    item_id: "",
    quantity: 1,
    purpose: "",
    description: "",
    indent_number: "",
    manual_date: today,
  });
  const [lines, setLines] = useState<
    {
      item_id: string;
      quantity: number;
      person_name: string;
      department: string;
      indent_number: string;
      manual_date: string;
    }[]
  >([
    {
      item_id: "",
      quantity: 1,
      person_name: "",
      department: "",
      indent_number: "",
      manual_date: today,
    },
  ]);

  useEffect(() => {
    if (prefill)
      setF({
        person_name: prefill.person_name,
        department: prefill.department || "",
        item_id: prefill.item_id || "",
        quantity: prefill.quantity,
        purpose: prefill.purpose || "",
        description: prefill.description || "",
        indent_number: prefill.indent_number || "",
        manual_date: today,
      });
    if (prefill && mode === "bulk") {
      setLines([
        {
          item_id: prefill.item_id || "",
          quantity: prefill.quantity,
          person_name: prefill.person_name,
          department: prefill.department || "",
          indent_number: prefill.indent_number || "",
          manual_date: today,
        },
      ]);
    }
  }, [prefill, mode]);

  const [busy, setBusy] = useState(false);
  const [sticker, setSticker] = useState<StickerData | null>(null);

  const addLine = () =>
    setLines([
      ...lines,
      {
        item_id: "",
        quantity: 1,
        person_name: "",
        department: "",
        indent_number: "",
        manual_date: today,
      },
    ]);
  const removeLine = (i: number) => setLines(lines.filter((_, idx) => idx !== i));
  const setLineItem = (i: number, v: string) => {
    const next = [...lines];
    next[i].item_id = v;
    setLines(next);
  };
  const setLineQty = (i: number, v: string) => {
    const next = [...lines];
    next[i].quantity = Math.max(1, Number(v) || 1);
    setLines(next);
  };
  const setLinePerson = (i: number, v: string) => {
    const next = [...lines];
    next[i].person_name = v;
    setLines(next);
  };
  const setLineDept = (i: number, v: string) => {
    const next = [...lines];
    next[i].department = v;
    setLines(next);
  };
  const setLineIndent = (i: number, v: string) => {
    const next = [...lines];
    next[i].indent_number = v;
    setLines(next);
  };
  const setLineDate = (i: number, v: string) => {
    const next = [...lines];
    next[i].manual_date = v;
    setLines(next);
  };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);

    if (mode === "single") {
      if (!f.item_id || !f.person_name.trim()) return toast.error("Person and material required");
      if (!f.indent_number.trim()) return toast.error("Indent book number is required");
      await issueSingle();
      return;
    }

    if (lines.some((l) => !l.item_id)) return toast.error("Select material for all lines");
    if (lines.some((l) => !l.quantity || l.quantity < 1))
      return toast.error("Quantity required for all lines");
    if (lines.some((l) => !l.person_name.trim()))
      return toast.error("Person name required for all lines");
    if (lines.some((l) => !l.indent_number.trim()))
      return toast.error("Indent book number required for all lines");

    const issuedTo: string[] = [];

    for (const line of lines) {
      const item = items.find((i: any) => i.id === line.item_id);
      const itemName = item?.name || "Item";

      const { data: txn, error } = await (supabase as any)
        .from("transactions")
        .insert({
          org,
          person_name: line.person_name.trim(),
          department: line.department.trim() || null,
          item_id: line.item_id,
          quantity: line.quantity,
          purpose: f.purpose.trim() || null,
          description: f.description.trim() || null,
          indent_number: line.indent_number.trim(),
          manual_date: line.manual_date || null,
          issued_by: user!.id,
          txn_number: "",
        })
        .select()
        .single();
      if (error) {
        setBusy(false);
        return toast.error(error.message);
      }

      issuedTo.push(line.person_name.trim());

      await (supabase as any).from("audit_log").insert({
        org,
        user_id: user!.id,
        user_email: user!.email,
        action: "issue_material",
        target: txn.id,
        details: {
          qty: line.quantity,
          item_id: line.item_id,
          item_name: itemName,
          unit: item?.unit || null,
          person_name: line.person_name.trim(),
          department: line.department.trim() || null,
          indent_number: line.indent_number.trim(),
          manual_date: line.manual_date || null,
        },
      });
    }

    qc.invalidateQueries();
    setBusy(false);
    setLines([
      {
        item_id: "",
        quantity: 1,
        person_name: "",
        department: "",
        indent_number: "",
        manual_date: today,
      },
    ]);
    toast.success(`Issued ${lines.length} material(s) to ${issuedTo.join(", ")}`);
    navigate({ to: "/history" });
    return;
  }

  async function issueSingle() {
    const item = items.find((i: any) => i.id === f.item_id);
    const itemName = item?.name || "Item";

    const { data: txn, error } = await (supabase as any)
      .from("transactions")
      .insert({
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
      })
      .select()
      .single();
    if (error) {
      setBusy(false);
      return toast.error(error.message);
    }

    await (supabase as any).from("audit_log").insert({
      org,
      user_id: user!.id,
      user_email: user!.email,
      action: "issue_material",
      target: txn.id,
      details: {
        qty: f.quantity,
        item_id: f.item_id,
        item_name: itemName,
        unit: item?.unit || null,
        person_name: f.person_name.trim(),
        indent_number: f.indent_number.trim(),
      },
    });
    if (prefillReq) {
      await (supabase as any)
        .from("material_requests")
        .update({ status: "fulfilled", fulfilled_txn_id: txn.id })
        .eq("id", prefillReq);
      await (supabase as any).from("audit_log").insert({
        org,
        user_id: user!.id,
        user_email: user!.email,
        action: "fulfill_request",
        target: prefillReq,
        details: { item_name: itemName, qty: f.quantity, person_name: f.person_name.trim() },
      });
    }

    const [{ data: purchaseRows }, { data: txnRows }, { data: itemRow }, { data: prof }] =
      await Promise.all([
        (supabase.from("purchases").select("quantity").eq("org", org) as any).eq(
          "item_id",
          f.item_id,
        ),
        (supabase.from("transactions").select("quantity").eq("org", org) as any).eq(
          "item_id",
          f.item_id,
        ),
        (supabase.from("items").select("quantity").eq("org", org) as any)
          .eq("id", f.item_id)
          .maybeSingle(),
        supabase.from("profiles").select("full_name,email").eq("id", user!.id).maybeSingle(),
      ]);
    const totalPurchased = (purchaseRows || []).reduce(
      (s: number, r: any) => s + (r.quantity || 0),
      0,
    );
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
      issueDate: f.manual_date
        ? new Date(f.manual_date + "T00:00:00").toLocaleDateString(undefined, {
            day: "2-digit",
            month: "short",
            year: "numeric",
          })
        : new Date(txn.created_at).toLocaleDateString(undefined, {
            day: "2-digit",
            month: "short",
            year: "numeric",
          }),
      issuedBy: issuedByName,
      txnNumber: txn.txn_number,
    });
  }

  const current = items.find((i: any) => i.id === f.item_id);

  return (
    <div className="mx-auto max-w-2xl">
      <header className="mb-5">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          {meta.name}
        </div>
        <div className="flex items-center gap-2">
          <h1 className="font-display text-2xl font-semibold">Issue material</h1>
          <div className="ml-2 inline-flex items-center gap-1 rounded-lg border bg-muted px-2 py-1 text-xs font-medium text-foreground">
            <label className="cursor-pointer inline-flex items-center gap-1">
              <input
                type="radio"
                checked={mode === "single"}
                onChange={() => setMode("single")}
                className="accent-primary"
              />{" "}
              Single
            </label>
            <label className="cursor-pointer inline-flex items-center gap-1">
              <input
                type="radio"
                checked={mode === "bulk"}
                onChange={() => setMode("bulk")}
                className="accent-primary"
              />{" "}
              Bulk
            </label>
          </div>
        </div>
        <p className="text-sm text-muted-foreground">
          Stock updates automatically. A printable sticker is generated for every single issue.
        </p>
      </header>
      <form onSubmit={submit} className="grid gap-4 rounded-2xl border bg-card p-6 md:grid-cols-2">
        {mode === "single" ? (
          <>
            <L t="Person name *" full>
              <Inp v={f.person_name} on={(v: string) => setF({ ...f, person_name: v })} />
            </L>
            <L t="Department / Class">
              <Inp v={f.department} on={(v: string) => setF({ ...f, department: v })} />
            </L>
            <L t="Indent Book Number *">
              <Inp v={f.indent_number} on={(v: string) => setF({ ...f, indent_number: v })} />
            </L>
            <L t="Manual date">
              <input
                type="date"
                value={f.manual_date}
                onChange={(e) => setF({ ...f, manual_date: e.target.value })}
                className="mt-1 block w-full rounded-lg border bg-background px-3 py-2 text-sm outline-none ring-ring/0 transition-all focus:ring-2"
              />
            </L>
          </>
        ) : null}

        {mode === "single" ? (
          <>
            <L t="Material *">
              <select
                required
                value={f.item_id}
                onChange={(e) => setF({ ...f, item_id: e.target.value })}
                className="mt-1 block w-full rounded-lg border bg-background px-3 py-2 text-sm outline-none ring-ring/0 transition-all focus:ring-2"
              >
                <option value="">Select…</option>
                {items.map((it: any) => (
                  <option key={it.id} value={it.id} disabled={it.quantity === 0}>
                    {it.name}
                    {it.unit ? ` (${it.unit})` : ""} — avail {it.quantity}
                  </option>
                ))}
              </select>
            </L>
            <L
              t={`Quantity ${current?.unit ? `(${current.unit}) ` : ""}* ${current ? `— max ${current.quantity}` : ""}`}
            >
              <Inp
                type="number"
                min={1}
                max={current?.quantity}
                v={f.quantity}
                on={(v: string) => setF({ ...f, quantity: Math.max(1, Number(v) || 1) })}
              />
            </L>
          </>
        ) : (
          <L t="Materials" full className="md:col-span-2">
            <div className="mt-1 space-y-2">
              {lines.map((line, i) => {
                const item = items.find((it: any) => it.id === line.item_id);
                return (
                  <div
                    key={i}
                    className="border rounded-lg p-3 flex flex-col gap-2 sm:flex-row sm:items-end"
                  >
                    <div className="flex flex-col gap-1 sm:flex-1 sm:max-w-[260px]">
                      <L t="Person name *">
                        <Inp
                          v={line.person_name}
                          on={(v: string) => setLinePerson(i, v)}
                          className="mt-1 block w-full rounded-lg border bg-background px-3 py-2 text-sm outline-none ring-ring/0 transition-all focus:ring-2"
                        />
                      </L>
                      <L t="Department / Class">
                        <Inp
                          v={line.department}
                          on={(v: string) => setLineDept(i, v)}
                          className="mt-1 block w-full rounded-lg border bg-background px-3 py-2 text-sm outline-none ring-ring/0 transition-all focus:ring-2"
                        />
                      </L>
                      <L t="Indent Book Number *">
                        <Inp
                          v={line.indent_number}
                          on={(v: string) => setLineIndent(i, v)}
                          className="mt-1 block w-full rounded-lg border bg-background px-3 py-2 text-sm outline-none ring-ring/0 transition-all focus:ring-2"
                        />
                      </L>
                      <L t="Manual date">
                        <input
                          type="date"
                          value={line.manual_date}
                          onChange={(e) => setLineDate(i, e.target.value)}
                          className="mt-1 block w-full rounded-lg border bg-background px-3 py-2 text-sm outline-none ring-ring/0 transition-all focus:ring-2"
                        />
                      </L>
                    </div>
                    <div className="flex flex-col gap-1 sm:flex-1 sm:min-w-0">
                      <div className="grid gap-2 sm:grid-cols-[1fr_100px]">
                        <L t="Material *">
                          <select
                            value={line.item_id}
                            onChange={(e) => setLineItem(i, e.target.value)}
                            className="block w-full rounded-lg border bg-background px-3 py-2 text-sm outline-none ring-ring/0 transition-all focus:ring-2"
                          >
                            <option value="">Select material…</option>
                            {items.map((it: any) => (
                              <option key={it.id} value={it.id} disabled={it.quantity === 0}>
                                {it.name}
                                {it.unit ? ` (${it.unit})` : ""} — avail {it.quantity}
                              </option>
                            ))}
                          </select>
                        </L>
                        <L t="Quantity">
                          <Inp
                            type="number"
                            min={1}
                            max={item?.quantity}
                            v={String(line.quantity)}
                            on={(v: string) => setLineQty(i, v)}
                          />
                        </L>
                      </div>
                      {lines.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeLine(i)}
                          className="rounded-lg p-1.5 text-muted-foreground hover:text-red-600 sm:mt-2"
                          aria-label="Remove line"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
              <button
                type="button"
                onClick={addLine}
                className="inline-flex items-center gap-1.5 text-xs text-primary underline-offset-4 hover:text-primary"
              >
                <Plus className="h-3 w-3" /> Add material line
              </button>
            </div>
          </L>
        )}

        <L t="Purpose">
          <Inp v={f.purpose} on={(v: string) => setF({ ...f, purpose: v })} />
        </L>
        <L t="Description / Remarks" full>
          <textarea
            rows={3}
            value={f.description}
            onChange={(e) => setF({ ...f, description: e.target.value })}
            className="mt-1 block w-full rounded-lg border bg-background px-3 py-2 text-sm outline-none ring-ring/0 transition-all focus:ring-2 placeholder:text-muted-foreground/40"
          />
        </L>
        <div className="md:col-span-2 flex items-center justify-between">
          <div className="text-xs text-muted-foreground">
            Issued by: <span className="font-medium text-foreground">{user?.email}</span>
          </div>
          <button
            disabled={busy}
            className="rounded-lg bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-60"
          >
            {busy ? "Saving…" : mode === "bulk" ? "Issue Materials" : "Issue Material"}
          </button>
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

function L({
  t,
  full,
  className,
  children,
}: {
  t: string;
  full?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <label className={`block ${full ? "md:col-span-2" : ""} ${className || ""}`}>
      <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{t}</span>
      {children}
    </label>
  );
}
function Inp({ v, on, type = "text", min, max }: any) {
  return (
    <input
      type={type}
      min={min}
      max={max}
      value={v}
      onChange={(e) => on(e.target.value)}
      className="mt-1 block w-full rounded-lg border bg-background px-3 py-2 text-sm outline-none ring-ring/0 transition-all focus:ring-2 placeholder:text-muted-foreground/40"
    />
  );
}
