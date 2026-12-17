import { createFileRoute, Link, Outlet, useRouterState } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/master")({
  head: () => ({ meta: [{ title: "Master data — AEMS Stock" }] }),
  component: MasterLayout,
});

const tabs = [
  { to: "/master/departments", label: "Departments" },
  { to: "/master/categories", label: "Categories" },
  { to: "/master/suppliers", label: "Supplier Names" },
  { to: "/master/items", label: "Saved Items" },
] as const;

function MasterLayout() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  return (
    <div className="mx-auto max-w-6xl">
      <header className="mb-5">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          Master data
        </div>
        <h1 className="font-display text-2xl font-semibold">Master</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Shared lists used across stock, issue, requests and reports. Changes here apply to the
          currently selected organisation.
        </p>
      </header>

      <div className="mb-5 flex flex-wrap gap-2 border-b pb-2">
        {tabs.map((tab) => (
          <Link
            key={tab.to}
            to={tab.to}
            className={`rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
              pathname === tab.to
                ? "bg-primary text-primary-foreground"
                : "bg-muted text-muted-foreground hover:bg-accent hover:text-foreground"
            }`}
          >
            {tab.label}
          </Link>
        ))}
      </div>

      <div className="space-y-5">
        <Outlet />
      </div>
    </div>
  );
}
