import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { CheckCircle2, Plus, Trash2 } from "lucide-react";
import { ORG_META, ORG_LIST, type Org } from "@/lib/department";
import { DepartmentPicker } from "@/components/DepartmentPicker";

export const Route = createFileRoute("/request")({
  head: () => ({
    meta: [
      { title: "Request material — School / College / Sanstha" },
      { name: "description", content: "Submit a material request to the department office." },
    ],
  }),
  component: PublicRequest,
});

function readOrgFromUrl(): Org {
  if (typeof window === "undefined") return "school";
  const q = new URLSearchParams(window.location.search).get("d");
  if (q && (ORG_LIST as string[]).includes(q)) return q as Org;
  return "school";
}

function PublicRequest() {
  const [org, setOrg] = useState<Org>(readOrgFromUrl());
  const meta = ORG_META[org];
  const [now, setNow] = useState(new Date());
  useEffect(() => { const i = setInterval(() => setNow(new Date()), 60_000); return () => clearInterval(i); }, []);

  const { data: items = [] } = useQuery({
    queryKey: ["public-items", org],
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("items").select("id,name,unit,quantity,category").eq("org", org).order("name");
      if (error) throw error;
      return data as any[];
    },
  });

  type Line = { item_id: string; quantity: number };
  const [form, setForm] = useState({
    person_name: "",
    department: "",
    purpose: "",
    description: "",
  });
  const [lines, setLines] = useState<Line[]>([{ item_id: "", quantity: 1 }]);
  useEffect(() => { setLines([{ item_id: "", quantity: 1 }]); }, [org]);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.person_name.trim()) { toast.error("Please enter your name"); return; }
    const valid = lines.filter((l) => l.item_id && l.quantity > 0);
    if (valid.length === 0) { toast.error("Add at least one material with quantity"); return; }
    setSubmitting(true);
    const payload = valid.map((l) => ({
      org,
      person_name: form.person_name.trim(),
      department: form.department.trim() || null,
      item_id: l.item_id,
      quantity: l.quantity,
      purpose: form.purpose.trim() || null,
      description: form.description.trim() || null,
      status: "pending",
    }));
    const { error } = await (supabase as any).from("material_requests").insert(payload);
    setSubmitting(false);
    if (error) { toast.error(error.message); return; }
    setDone(true);
  }

  const orgOptions = useMemo(() => ORG_LIST.map((o) => ({ v: o, label: ORG_META[o].short })), []);
  const itemById = useMemo(() => new Map<string, any>((items as any[]).map((i) => [i.id, i])), [items]);

  function updateLine(idx: number, patch: Partial<Line>) {
    setLines((prev) => prev.map((l, i) => (i === idx ? { ...l, ...patch } : l)));
  }
  function addLine() { setLines((prev) => [...prev, { item_id: "", quantity: 1 }]); }
  function removeLine(idx: number) { setLines((prev) => prev.length === 1 ? prev : prev.filter((_, i) => i !== idx)); }

  if (done) {
    return (
      <div className="min-h-screen grid place-items-center px-4">
        <div className="w-full max-w-md rounded-xl border bg-card p-7 text-center shadow-sm">
          <CheckCircle2 className="mx-auto h-12 w-12 text-success" />
          <h1 className="mt-3 font-display text-2xl font-semibold">Request submitted</h1>
          <p className="mt-2 text-sm text-muted-foreground">The {meta.short} office has been notified. You will be informed when your material is ready.</p>
          <button onClick={() => { setDone(false); setForm({ person_name: "", department: "", purpose: "", description: "" }); setLines([{ item_id: "", quantity: 1 }]); }}
            className="mt-5 rounded-md bg-primary px-4 py-2 text-sm text-primary-foreground">Submit another</button>
          <Link to="/" className="mt-3 block text-xs text-muted-foreground hover:underline">← back home</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen grid place-items-center px-4 py-10">
      <div className="w-full max-w-2xl rounded-xl border bg-card p-7 shadow-sm">
        <Link to="/" className="text-xs text-muted-foreground hover:underline">← back</Link>
        <div className="mt-2 text-[11px] font-semibold uppercase tracking-wider" style={{ color: meta.accent }}>{meta.name}</div>
        <h1 className="mt-1 font-display text-2xl font-semibold">Request material</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {now.toLocaleString(undefined, { dateStyle: "full", timeStyle: "short" })}
        </p>
        <form onSubmit={submit} className="mt-5 grid gap-4 md:grid-cols-2">
          <Field label="Organization *" className="md:col-span-2">
            <select value={org} onChange={(e)=>{ setOrg(e.target.value as Org); }} className="input">
              {orgOptions.map((o) => <option key={o.v} value={o.v}>{ORG_META[o.v].name}</option>)}
            </select>
          </Field>
          <Field label="Your name *" className="md:col-span-2">
            <input required value={form.person_name} onChange={(e)=>setForm({...form, person_name: e.target.value})}
              className="input" placeholder="e.g. Rahul Patil" />
          </Field>
          <Field label="Sub-department / Class">
            <DepartmentPicker
              org={org}
              value={form.department}
              onChange={(v)=>setForm({...form, department: v})}
              placeholder="Search or select…"
              allowAdd={false}
              className="w-full"
            />
          </Field>
          <Field label="Purpose">
            <input value={form.purpose} onChange={(e)=>setForm({...form, purpose: e.target.value})}
              className="input" placeholder="e.g. Classroom work" />
          </Field>
          <div className="md:col-span-2 rounded-lg border bg-muted/30 p-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Materials *</span>
              <button type="button" onClick={addLine} className="inline-flex items-center gap-1 rounded-md border bg-background px-2 py-1 text-xs hover:bg-accent">
                <Plus className="h-3 w-3" /> Add another material
              </button>
            </div>
            <div className="space-y-2">
              {lines.map((l, idx) => {
                const it = itemById.get(l.item_id);
                const unit = it?.unit || "";
                return (
                  <div key={idx} className="grid grid-cols-[1fr_130px_36px] gap-2">
                    <select value={l.item_id} onChange={(e) => updateLine(idx, { item_id: e.target.value })} className="input">
                      <option value="">Select material…</option>
                      {items.map((i: any) => (
                        <option key={i.id} value={i.id}>{i.name}{i.unit?` (${i.unit})`:""}</option>
                      ))}
                    </select>
                    <div className="flex items-center">
                      <input type="number" min={1} value={l.quantity} onChange={(e) => updateLine(idx, { quantity: Math.max(1, Number(e.target.value) || 1) })} className="input" />
                      <span className="ml-2 min-w-[3rem] text-xs text-muted-foreground">{unit || "unit"}</span>
                    </div>
                    <button type="button" onClick={() => removeLine(idx)} disabled={lines.length === 1} className="rounded p-1.5 text-destructive hover:bg-destructive/10 disabled:opacity-30" title="Remove">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
          <Field label="Notes" className="md:col-span-2">
            <textarea rows={3} value={form.description} onChange={(e)=>setForm({...form, description: e.target.value})}
              className="input" />
          </Field>
          <div className="md:col-span-2">
            <button disabled={submitting} className="w-full rounded-md bg-primary py-2.5 font-medium text-primary-foreground disabled:opacity-60">
              {submitting ? "Sending…" : "Send request"}
            </button>
          </div>
        </form>
      </div>
      <style>{`.input{margin-top:.25rem;width:100%;border-radius:.4rem;border:1px solid var(--border);background:var(--background);padding:.55rem .75rem;outline:none}.input:focus{box-shadow:0 0 0 2px var(--ring)}`}</style>
    </div>
  );
}

function Field({ label, className, children }: { label: string; className?: string; children: React.ReactNode }) {
  return (
    <label className={`block ${className||""}`}>
      <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</span>
      {children}
    </label>
  );
}
