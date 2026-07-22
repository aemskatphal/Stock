import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useOrg } from "@/lib/department";
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid,
  PieChart, Pie, Cell, Legend,
} from "recharts";

const CHART_COLORS = ["#0ea5e9","#f97316","#22c55e","#a855f7","#ef4444","#14b8a6","#eab308","#ec4899","#6366f1","#84cc16"];

export function ChartsSection({ from, to }: { from: string; to: string }) {
  const { current: org } = useOrg();
  const fromIso = new Date(from + "T00:00:00").toISOString();
  const toIso = new Date(to + "T23:59:59").toISOString();

  const { data: txns = [] } = useQuery({
    queryKey: ["chart-txns", org, fromIso, toIso],
    queryFn: async () => {
      const { data, error } = await (supabase.from("transactions")
        .select("quantity,items(name,category)").eq("org", org) as any)
        .gte("created_at", fromIso).lte("created_at", toIso);
      if (error) throw error; return data as any[];
    },
  });

  const byItem = useMemo(() => {
    const m = new Map<string, number>();
    for (const t of txns) {
      const n = t.items?.name ?? "—";
      m.set(n, (m.get(n) ?? 0) + (t.quantity ?? 0));
    }
    return Array.from(m, ([name, qty]) => ({ name, qty })).sort((a, b) => b.qty - a.qty);
  }, [txns]);

  const byCategory = useMemo(() => {
    const m = new Map<string, number>();
    for (const t of txns) {
      const c = t.items?.category ?? "Uncategorized";
      m.set(c, (m.get(c) ?? 0) + (t.quantity ?? 0));
    }
    return Array.from(m, ([name, value]) => ({ name, value }));
  }, [txns]);

  return (
    <section className="space-y-4">
      <div className="text-sm text-muted-foreground font-medium">Charts for {from}{from !== to ? ` → ${to}` : ""}</div>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-xl border bg-card p-5 shadow-sm">
          <h3 className="font-semibold text-sm">Issued by category</h3>
          <div className="h-72">
            {byCategory.length === 0 ? (
              <div className="grid h-full place-items-center text-sm text-muted-foreground">No data in range</div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={byCategory} dataKey="value" nameKey="name" outerRadius={90} label>
                    {byCategory.map((_, i) => <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />)}
                  </Pie>
                  <Legend /><Tooltip />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="rounded-xl border bg-card p-5 shadow-sm">
          <h3 className="font-semibold text-sm">Total issued per item</h3>
          <div className="h-72">
            {byItem.length === 0 ? (
              <div className="grid h-full place-items-center text-sm text-muted-foreground">No data in range</div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={byItem} margin={{ left: 0, right: 8, top: 8, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                  <XAxis dataKey="name" tick={{ fontSize: 11 }} interval={0} angle={-20} textAnchor="end" height={70} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="qty" radius={[6, 6, 0, 0]}>
                    {byItem.map((_, i) => <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />)}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
