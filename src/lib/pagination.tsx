import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

export type PageSize = 50 | 100 | "all";

export function usePagination<T>(items: T[], initial: PageSize = 50) {
  const [pageSize, setPageSize] = useState<PageSize>(initial);
  const [page, setPage] = useState(1);

  const total = items.length;
  const effectiveSize = pageSize === "all" ? Math.max(total, 1) : pageSize;
  const totalPages = Math.max(1, Math.ceil(total / effectiveSize));

  // Clamp page whenever inputs change.
  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
    if (page < 1) setPage(1);
  }, [page, totalPages]);

  // Reset to page 1 whenever filters shrink results below current page.
  useEffect(() => {
    setPage(1);
  }, [pageSize, total === 0 ? 0 : Math.min(total, 1)]); // trigger on toggle empty/not

  const paged = useMemo(() => {
    if (pageSize === "all") return items;
    const start = (page - 1) * effectiveSize;
    return items.slice(start, start + effectiveSize);
  }, [items, page, pageSize, effectiveSize]);

  return { page, setPage, pageSize, setPageSize, paged, total, totalPages };
}

export function PageSizeSelect({
  value,
  onChange,
}: {
  value: PageSize;
  onChange: (v: PageSize) => void;
}) {
  return (
    <label className="inline-flex items-center gap-2 text-xs text-muted-foreground">
      Rows
      <select
        value={String(value)}
        onChange={(e) => {
          const v = e.target.value;
          onChange(v === "all" ? "all" : (Number(v) as PageSize));
        }}
        className="rounded-md border bg-background px-2 py-1.5 text-sm text-foreground"
      >
        <option value="50">50</option>
        <option value="100">100</option>
        <option value="all">All</option>
      </select>
    </label>
  );
}

export function PaginationBar({
  page,
  totalPages,
  total,
  pageSize,
  onPageChange,
}: {
  page: number;
  totalPages: number;
  total: number;
  pageSize: PageSize;
  onPageChange: (p: number) => void;
}) {
  if (total === 0) return null;
  const pages = getPageList(page, totalPages);
  const from = pageSize === "all" ? 1 : (page - 1) * pageSize + 1;
  const to = pageSize === "all" ? total : Math.min(total, page * pageSize);

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
      <div>
        Showing <span className="font-medium text-foreground">{from}</span>–
        <span className="font-medium text-foreground">{to}</span> of{" "}
        <span className="font-medium text-foreground">{total}</span>
      </div>
      {pageSize !== "all" && totalPages > 1 && (
        <div className="flex items-center gap-1">
          <button
            onClick={() => onPageChange(page - 1)}
            disabled={page <= 1}
            className="inline-flex items-center gap-1 rounded border bg-background px-2 py-1 disabled:opacity-40"
          >
            <ChevronLeft className="h-3 w-3" /> Previous
          </button>
          {pages.map((p, idx) =>
            p === "…" ? (
              <span key={`e${idx}`} className="px-2">
                …
              </span>
            ) : (
              <button
                key={p}
                onClick={() => onPageChange(p)}
                className={`min-w-8 rounded border px-2 py-1 ${
                  p === page
                    ? "bg-primary text-primary-foreground border-primary"
                    : "bg-background hover:bg-muted"
                }`}
              >
                {p}
              </button>
            ),
          )}
          <button
            onClick={() => onPageChange(page + 1)}
            disabled={page >= totalPages}
            className="inline-flex items-center gap-1 rounded border bg-background px-2 py-1 disabled:opacity-40"
          >
            Next <ChevronRight className="h-3 w-3" />
          </button>
        </div>
      )}
    </div>
  );
}

function getPageList(current: number, total: number): (number | "…")[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const out: (number | "…")[] = [1];
  const start = Math.max(2, current - 1);
  const end = Math.min(total - 1, current + 1);
  if (start > 2) out.push("…");
  for (let i = start; i <= end; i++) out.push(i);
  if (end < total - 1) out.push("…");
  out.push(total);
  return out;
}
