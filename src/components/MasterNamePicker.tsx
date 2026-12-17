import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { logAudit } from "@/lib/audit";
import { useMasterNames } from "@/lib/useMasterNames";
import { toast } from "sonner";
import { Check, Plus } from "lucide-react";

export type MasterTable = "departments" | "categories" | "suppliers";

type Row = { id: string; name: string };

type Props = {
  org: string;
  table: MasterTable;
  /** Singular label, e.g. "Category" — used in the inline Add row. */
  label: string;
  /** Plural label, e.g. "categories" — used in empty/loading messages. */
  plural: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  allowAdd?: boolean;
  className?: string;
  disabled?: boolean;
  /** Optional audit action when a new name is created inline. */
  auditAction?: string;
};

/**
 * Searchable select for an org-scoped master list, with an inline "Add new …"
 * row pinned to the bottom of the dropdown (the options alone scroll).
 * The stored value is the NAME, so existing text columns keep working.
 */
export function MasterNamePicker({
  org,
  table,
  label,
  plural,
  value,
  onChange,
  placeholder = "Search or select…",
  allowAdd = true,
  className = "",
  disabled = false,
  auditAction,
}: Props) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState(value);
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState("");
  const [saving, setSaving] = useState(false);
  const lastEmitted = useRef(value);
  const searchDebounce = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Shared cached list — instant on reopen / page switch.
  const { data: rows = [], isLoading } = useMasterNames(table, org);

  // Sync only when the parent changes the value outside this picker
  // (e.g. an edit-form prefill). Typing clears the value but must keep
  // the text the user is searching with.
  useEffect(() => {
    if (value !== lastEmitted.current) {
      lastEmitted.current = value;
      setSearch(value);
    }
  }, [value]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) => r.name.toLowerCase().includes(q));
  }, [rows, search]);

  function select(row: Row) {
    lastEmitted.current = row.name;
    onChange(row.name);
    setSearch(row.name);
    setOpen(false);
    setAdding(false);
  }

  async function add() {
    const name = newName.trim();
    if (!name) {
      toast.error(`Enter a ${label.toLowerCase()} name`);
      return;
    }

    const existing = rows.find((r) => r.name.toLowerCase() === name.toLowerCase());
    if (existing) {
      select(existing);
      setNewName("");
      toast.info(`${label} already exists — selected it`);
      return;
    }

    setSaving(true);
    const { data, error } = await (supabase as any)
      .from(table)
      .insert({ name, org })
      .select("id,name")
      .single();
    setSaving(false);

    if (error) {
      toast.error(error.message);
      return;
    }

    if (auditAction) await logAudit(auditAction, name, { name });
    await qc.invalidateQueries({ queryKey: [table, org] });
    select(data as Row);
    setNewName("");
    toast.success(`Added “${data.name}”`);
  }

  const handleSearchChange = useCallback(
    (next: string) => {
      if (searchDebounce.current) window.clearTimeout(searchDebounce.current);
      setSearch(next);
      setOpen(true);
      if (next !== value) {
        lastEmitted.current = "";
        onChange("");
      }
    },
    [value],
  );

  return (
    <div
      className={`relative mt-1 ${className}`}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) {
          window.setTimeout(() => setOpen(false), 120);
        }
      }}
    >
      <input
        value={search}
        disabled={disabled}
        placeholder={placeholder}
        onFocus={() => setOpen(true)}
        onChange={(e) => handleSearchChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") setOpen(false);
        }}
        className="!mt-0 block w-full rounded-lg border bg-background px-3 py-2 text-sm outline-none ring-ring/0 transition-all focus:ring-2 placeholder:text-muted-foreground/40 disabled:opacity-60"
      />

      {open && (
        <div className="absolute z-30 mt-1 w-full overflow-hidden rounded-lg border bg-popover shadow-lg">
          {/* Only options scroll; Add stays pinned at the bottom. */}
          <div className="max-h-56 overflow-auto p-1">
            {isLoading && (
              <div className="px-2 py-2 text-xs text-muted-foreground">Loading {plural}…</div>
            )}

            {!isLoading && filtered.length === 0 && (
              <div className="px-2 py-2 text-xs text-muted-foreground">No {plural} found.</div>
            )}

            {filtered.map((row) => {
              const base =
                "flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-sm transition-colors hover:bg-accent";
              const selected = row.name === value ? "bg-accent font-medium" : "";
              const rowClass = selected ? `${base} ${selected}` : base;
              return (
                <button
                  type="button"
                  key={row.id}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => select(row)}
                  className={rowClass}
                >
                  <span>{row.name}</span>
                  {row.name === value && <Check className="h-3.5 w-3.5 text-primary" />}
                </button>
              );
            })}
          </div>

          {allowAdd && (
            <div className="border-t bg-popover p-1">
              {!adding ? (
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => setAdding(true)}
                  className="flex w-full items-center gap-1.5 rounded-md px-2 py-1.5 text-left text-xs font-medium text-primary transition-colors hover:bg-accent"
                >
                  <Plus className="h-3.5 w-3.5" /> Add new {label.toLowerCase()}
                </button>
              ) : (
                <div className="flex items-center gap-1 p-1">
                  <input
                    autoFocus
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        void add();
                      }
                      if (e.key === "Escape") setAdding(false);
                    }}
                    placeholder={`${label} name`}
                    className="min-w-0 flex-1 rounded-md border bg-background px-2 py-1 text-xs outline-none focus:ring-2"
                  />
                  <button
                    type="button"
                    disabled={saving}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => void add()}
                    className="rounded-md bg-primary px-2 py-1 text-xs text-primary-foreground disabled:opacity-60"
                  >
                    {saving ? "…" : "Save"}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
