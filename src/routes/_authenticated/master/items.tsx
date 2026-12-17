import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useOrg } from "@/lib/department";

export const Route = createFileRoute("/_authenticated/master/items")({
  component: SavedItems,
});

function SavedItems() {
  const { current: org } = useOrg();
  const [search, setSearch] = useState("");

  const { data: items = [], isLoading } = useQuery({
    queryKey: ["items", org],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("items")
        .select("id,name,category,unit,quantity,min_quantity,supplier")
        .eq("org", org)
        .order("name");
      if (error) throw error;
      return data as any[];
    },
  });

  const q = search.trim().toLowerCase();
  const filtered = q
    ? items.filter((i: any) =>
        [i.name, i.category, i.supplier, i.unit].some((v) =>
          String(v ?? "").toLowerCase().includes(q),
        ),
      )
    : items;

  return (
    <section className="rounded-2xl border bg-card p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-display text-lg font-semibold">Saved Items</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Item master used by Issue Material, Purchases, Returns and Reports.
          </p>
        </div>
        <Link
          to="/stock"
          className="inline-flex items-center justify-center rounded-lg border bg-background px-3 py-2 text-sm font-medium hover:bg-accent"
        >
          Manage in Stock
        </Link>
      </div>

      <input
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Search name, category, unit or supplier…"
        className="mt-4 w-full rounded-lg border bg-background px-3 py-2 text-sm outline-none focus:ring-2"
      />

      <div className="mt-4 overflow-hidden rounded-xl border">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-left text-xs uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="px-4 py-2">Item</th>
              <th className="px-4 py-2">Category</th>
              <th className="px-4 py-2">Unit</th>
              <th className="px-4 py-2">Supplier</th>
              <th className="px-4 py-2 text-right">In stock</th>
              <th className="px-4 py-2 text-right">Min</th>
            </tr>
          </thead>
          <tbody>
            {isLoading && (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-muted-foreground">
                  Loading…
                </td>
              </tr>
            )}
            {!isLoading && filtered.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-muted-foreground">
                  No saved items found.
                </td>
              </tr>
            )}
            {filtered.map((item: any) => (
              <tr key={item.id} className="border-t">
                <td className="px-4 py-2 font-medium">{item.name}</td>
                <td className="px-4 py-2">{item.category || "—"}</td>
                <td className="px-4 py-2">{item.unit || "—"}</td>
                <td className="px-4 py-2">{item.supplier || "—"}</td>
                <td className="px-4 py-2 text-right">{item.quantity}</td>
                <td className="px-4 py-2 text-right text-muted-foreground">{item.min_quantity}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
