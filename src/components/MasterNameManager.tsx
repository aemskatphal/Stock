import { useCallback, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useOrg } from "@/lib/department";
import { useMasterNames } from "@/lib/useMasterNames";
import { logAudit } from "@/lib/audit";
import { toast } from "sonner";
import { Plus, RotateCw, Search, Trash2 } from "lucide-react";

type MasterTable = "departments" | "categories" | "suppliers";

type Row = { id: string; name: string; created_at?: string };

type Props = {
  table: MasterTable;
  title: string;
  description: string;
  singular: string;
  actionPrefix: string;
  /** Where this list is used, so the mapping is visible in Master. */
  usedIn: string;
};

export function MasterNameManager({ table, title, description, singular, actionPrefix, usedIn }: Props) {
  const { current: org } = useOrg();
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [optimisticRows, setOptimisticRows] = useState<Row[]>([]);
  const searchDebounce = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Shared cached list — instant on page switch / reopen.
  const { data: rows = [], isLoading, isFetching } = useMasterNames(table, org);

  const allRows = useMemo(() => (optimisticRows.length ? optimisticRows : rows), [rows, optimisticRows]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return q ? allRows.filter((r) => r.name.toLowerCase().includes(q)) : allRows;
  }, [allRows, search]);

  async function add() {
    const trimmed = name.trim();
    if (!trimmed) {
      toast.error(`Enter a ${singular.toLowerCase()} name`);
      return;
    }
    if (allRows.some((r) => r.name.toLowerCase() === trimmed.toLowerCase())) {
      toast.error(`${singular} already exists`);
      return;
    }

    // Optimistic: show immediately, roll back if the server rejects it.
    const optimistic: Row = { id: `opt-${Date.now()}`, name: trimmed, created_at: new Date().toISOString() };
    setOptimisticRows((prev) => [...prev, optimistic]);
    setName("");
    setSearch("");
    setBusy(true);

    const { error } = await (supabase as any).from(table).insert({ name: trimmed, org });
    setBusy(false);

    if (error) {
      setOptimisticRows((prev) => prev.filter((r) => r.id !== optimistic.id));
      toast.error(error.message);
      return;
    }

    await logAudit(`${actionPrefix}_create`, trimmed, { name: trimmed, org });
    await qc.invalidateQueries({ queryKey: [table, org] });
    setOptimisticRows([]);
    toast.success(`${singular} “${trimmed}” saved`);
  }

  async function remove(row: Row) {
    if (!window.confirm(`Delete “${row.name}”? Existing records will keep their saved text.`)) return;

    // Optimistic removal.
    const wasOptimistic = row.id.startsWith("opt-");
    setOptimisticRows((prev) => prev.filter((r) => r.id !== row.id));
    setBusy(true);

    if (!wasOptimistic) {
      const { error } = await (supabase as any).from(table).delete().eq("id", row.id);
      setBusy(false);
      if (error) {
        // Restore on failure.
        setOptimisticRows((prev) => [...prev, row]);
        toast.error(error.message);
        return;
      }
      await logAudit(`${actionPrefix}_delete`, row.name, { name: row.name, org });
    }
    setBusy(false);
    await qc.invalidateQueries({ queryKey: [table, org] });
    toast.success(`${singular} deleted`);
  }

  const handleSearchChange = useCallback(
    (next: string) => {
      if (searchDebounce.current) window.clearTimeout(searchDebounce.current);
      setSearch(next);
    },
    [],
  );

  return (
    <section className="rounded-2xl border bg-card p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-semibold">{title}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{description}</p>
        </div>
        <span className="rounded-full bg-muted px-3 py-1 text-xs text-muted-foreground">
          Used in: {usedIn}
        </span>
      </div>

      <div className="mt-4 flex flex-col gap-2 sm:flex-row">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void add();
            }
          }}
          placeholder={`New ${singular.toLowerCase()} name`}
          className="min-w-0 flex-1 rounded-lg border bg-background px-3 py-2 text-sm outline-none focus:ring-2"
        />
        <button
          type="button"
          disabled={busy}
          onClick={() => void add()}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-60"
        >
          <Plus className="h-4 w-4" /> Add {singular.toLowerCase()}
        </button>
      </div>

      <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            value={search}
            onChange={(e) => handleSearchChange(e.target.value)}
            placeholder={`Search ${title.toLowerCase()}…`}
            className="w-full rounded-lg border bg-background py-2 pl-9 pr-3 text-sm outline-none focus:ring-2"
          />
        </div>
        <button
          type="button"
          disabled={isFetching}
          onClick={() => void qc.invalidateQueries({ queryKey: [table, org] })}
          title="Refresh from other pages"
          className="inline-flex items-center justify-center gap-1.5 rounded-lg border bg-background px-3 py-2 text-sm text-muted-foreground hover:bg-accent disabled:opacity-60"
        >
          <RotateCw className={`h-4 w-4 ${isFetching ? "animate-spin" : ""}`} /> Refresh
        </button>
      </div>

      <div className="mt-3 overflow-hidden rounded-xl border">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-left text-xs uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="px-4 py-2">Name</th>
              <th className="px-4 py-2">Added</th>
              <th className="px-4 py-2 text-right">Action</th>
            </tr>
          </thead>
          <tbody>
            {isLoading && (
              <tr>
                <td colSpan={3} className="px-4 py-6 text-center text-muted-foreground">
                  Loading…
                </td>
              </tr>
            )}
            {!isLoading && filtered.length === 0 && (
              <tr>
                <td colSpan={3} className="px-4 py-6 text-center text-muted-foreground">
                  {search.trim()
                    ? `No ${title.toLowerCase()} match “${search.trim()}”.`
                    : `No ${title.toLowerCase()} yet.`}
                </td>
              </tr>
            )}
            {filtered.map((row) => (
              <tr key={row.id} className={`border-t ${row.id.startsWith("opt-") ? "bg-accent/30" : ""}`}>
                <td className="px-4 py-2 font-medium">{row.name}</td>
                <td className="px-4 py-2 text-xs text-muted-foreground">
                  {row.created_at
                    ? new Date(row.created_at).toLocaleDateString(undefined, {
                        day: "2-digit",
                        month: "short",
                        year: "numeric",
                      })
                    : "—"}
                </td>
                <td className="px-4 py-2 text-right">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void remove(row)}
                    className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-muted-foreground hover:bg-destructive/10 hover:text-destructive disabled:opacity-60"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Delete
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="mt-3 text-xs text-muted-foreground">
        {allRows.length} saved · entries added from Issue Material, Stock or Orders appear here automatically.
      </p>
    </section>
  );
}
