// Shared export helpers for CSV, Excel (.xls via HTML), and PDF.
// PDF uses jsPDF dynamically to keep initial bundle small.
// Each helper accepts an optional `audit` context so that every download /
// print action shows up in the Dashboard Daily Report / Reports > User-wise
// activity log without requiring the caller to remember a separate log call.
import { logAudit } from "./audit";

export type AuditCtx = { action?: string; target?: string; details?: Record<string, any> };

function fireAudit(defaultAction: string, name: string, audit?: AuditCtx) {
  const action = audit?.action ?? defaultAction;
  const target = audit?.target ?? name;
  const details = { file: name, ...(audit?.details ?? {}) };
  // fire-and-forget
  void logAudit(action, target, details);
}


export function downloadCsv(name: string, rows: (string | number)[][], audit?: AuditCtx) {
  const csv = rows
    .map((r) =>
      r
        .map((c) => {
          const s = String(c ?? "");
          return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
        })
        .join(","),
    )
    .join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  triggerDownload(blob, name);
  fireAudit("export_csv", name, audit);
}

export function downloadXls(name: string, rows: (string | number)[][], audit?: AuditCtx) {
  const html = `<table border="1">${rows
    .map((r, i) => {
      const tag = i === 0 ? "th" : "td";
      return `<tr>${r.map((c) => `<${tag}>${escapeHtml(String(c ?? ""))}</${tag}>`).join("")}</tr>`;
    })
    .join("")}</table>`;
  const blob = new Blob(
    [`\uFEFF<html><head><meta charset="utf-8"></head><body>${html}</body></html>`],
    { type: "application/vnd.ms-excel" },
  );
  triggerDownload(blob, name);
  fireAudit("export_excel", name, audit);
}

export async function downloadPdf(
  name: string,
  title: string,
  headers: string[],
  rows: (string | number)[][],
  audit?: AuditCtx,
) {
  const jspdfMod: any = await import("jspdf");
  const JsPDFCtor: any = jspdfMod.jsPDF || jspdfMod.default;
  const pdf = new JsPDFCtor({ unit: "pt", format: "a4", orientation: "landscape" });

  const pageW = pdf.internal.pageSize.getWidth();
  const pageH = pdf.internal.pageSize.getHeight();
  const margin = 32;

  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(16);
  pdf.text(title, margin, margin + 6);
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(9);
  pdf.text(new Date().toLocaleString(), margin, margin + 22);

  // Compute column widths
  const usableW = pageW - margin * 2;
  const colCount = headers.length;
  const colW = usableW / colCount;
  const rowH = 18;
  let y = margin + 44;

  function drawHeader() {
    pdf.setFillColor(30, 30, 30);
    pdf.rect(margin, y, usableW, rowH, "F");
    pdf.setTextColor(255, 255, 255);
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(9);
    headers.forEach((h, i) => {
      pdf.text(String(h), margin + i * colW + 4, y + 12);
    });
    y += rowH;
    pdf.setTextColor(20, 20, 20);
    pdf.setFont("helvetica", "normal");
  }

  drawHeader();

  for (const r of rows) {
    if (y + rowH > pageH - margin) {
      pdf.addPage();
      y = margin;
      drawHeader();
    }
    r.forEach((c, i) => {
      const txt = String(c ?? "");
      const maxChars = Math.floor(colW / 4.2);
      const clipped = txt.length > maxChars ? txt.slice(0, maxChars - 1) + "…" : txt;
      pdf.text(clipped, margin + i * colW + 4, y + 12);
    });
    pdf.setDrawColor(220, 220, 220);
    pdf.line(margin, y + rowH, margin + usableW, y + rowH);
    y += rowH;
  }

  pdf.save(name);
  fireAudit("export_pdf", name, audit ?? { details: { title } });
}

function triggerDownload(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}

function escapeHtml(s: string) {
  return s.replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string),
  );
}

/**
 * Open a new window containing the given HTML and trigger print.
 * Used for "print only this section" flows.
 */
export function printHtml(title: string, bodyHtml: string, audit?: AuditCtx) {
  const win = window.open("", "_blank", "width=900,height=700");
  if (!win) return;
  win.document.write(`<!doctype html><html><head><title>${escapeHtml(title)}</title>
    <style>
      @page { size: A4 landscape; margin: 12mm; }
      body { font-family: ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif; color: #111; margin: 0; padding: 16px; }
      h1 { font-size: 18px; margin: 0 0 4px; }
      .meta { font-size: 11px; color: #555; margin-bottom: 12px; }
      table { width: 100%; border-collapse: collapse; font-size: 11px; }
      th, td { border: 1px solid #ccc; padding: 6px 8px; text-align: left; vertical-align: top; }
      thead { background: #111; color: #fff; }
      tfoot td { font-weight: 600; }
    </style></head><body>
    <h1>${escapeHtml(title)}</h1>
    <div class="meta">Generated ${escapeHtml(new Date().toLocaleString())}</div>
    ${bodyHtml}
    <script>window.onload=()=>{setTimeout(()=>{window.print();},200);};window.onafterprint=()=>window.close();</script>
    </body></html>`);
  win.document.close();
  fireAudit("print_report", title, audit);
}

export function tableHtml(headers: string[], rows: (string | number)[][]) {
  return `<table>
    <thead><tr>${headers.map((h) => `<th>${escapeHtml(String(h))}</th>`).join("")}</tr></thead>
    <tbody>${rows
      .map(
        (r) =>
          `<tr>${r.map((c) => `<td>${escapeHtml(String(c ?? ""))}</td>`).join("")}</tr>`,
      )
      .join("")}</tbody>
  </table>`;
}
