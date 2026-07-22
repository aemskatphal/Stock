import { useRef, useState } from "react";
import { IssueSticker, type StickerData } from "./IssueSticker";
import { Printer, Download, X, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";

export function IssueStickerDialog({
  data,
  onClose,
}: {
  data: StickerData;
  onClose: () => void;
}) {
  const stickerRef = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState<"print" | "pdf" | null>(null);

  async function handlePrint() {
    if (!stickerRef.current) return;
    setBusy("print");
    try {
      const html = stickerRef.current.outerHTML;
      const win = window.open("", "_blank", "width=480,height=320");
      if (!win) {
        toast.error("Allow popups to print the sticker");
        return;
      }
      win.document.write(`<!doctype html><html><head><title>Issue Sticker</title>
        <style>
          @page { size: auto; margin: 8mm; }
          html,body { margin:0; padding:0; background:#fff; }
          body { display:flex; align-items:flex-start; justify-content:flex-start; padding:8px; }
        </style></head><body>${html}
        <script>window.onload=()=>{setTimeout(()=>{window.print();},150);};window.onafterprint=()=>window.close();</script>
        </body></html>`);
      win.document.close();
    } finally {
      setBusy(null);
    }
  }

  async function handlePdf() {
    if (!stickerRef.current) return;
    setBusy("pdf");
    try {
      const [{ default: html2canvas }, jspdfMod] = await Promise.all([
        import("html2canvas"),
        import("jspdf"),
      ]);
      const JsPDFCtor: any = (jspdfMod as any).jsPDF || (jspdfMod as any).default;
      const node = stickerRef.current;
      const canvas = await html2canvas(node, {
        scale: 3,
        backgroundColor: "#ffffff",
        useCORS: true,
      });
      const img = canvas.toDataURL("image/png");
      // Size PDF to actual rendered sticker dimensions (in inches), so it's not stretched.
      const widthIn = node.offsetWidth / 96;
      const heightIn = node.offsetHeight / 96;
      const pdf = new JsPDFCtor({
        unit: "in",
        format: [widthIn + 0.2, heightIn + 0.2],
        orientation: widthIn > heightIn ? "landscape" : "portrait",
      });
      pdf.addImage(img, "PNG", 0.1, 0.1, widthIn, heightIn);
      pdf.save(`issue-sticker-${data.txnNumber || Date.now()}.pdf`);
      toast.success("Sticker PDF downloaded");
    } catch (err: any) {
      console.error(err);
      toast.error(err?.message || "Could not generate PDF");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-xl border bg-card p-5 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center gap-2">
          <CheckCircle2 className="h-5 w-5 text-green-600" />
          <h2 className="text-lg font-semibold">Material Issued Successfully</h2>
        </div>

        <div className="my-4 flex justify-center rounded-lg bg-muted/40 p-3">
          <IssueSticker ref={stickerRef} data={data} />
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2">
          <button
            onClick={onClose}
            className="inline-flex items-center gap-1.5 rounded-md border bg-background px-3 py-2 text-sm font-medium hover:bg-muted"
          >
            <X className="h-4 w-4" /> Close
          </button>
          <button
            onClick={handlePdf}
            disabled={busy !== null}
            className="inline-flex items-center gap-1.5 rounded-md border bg-background px-3 py-2 text-sm font-medium hover:bg-muted disabled:opacity-60"
          >
            <Download className="h-4 w-4" /> {busy === "pdf" ? "Preparing…" : "Download PDF"}
          </button>
          <button
            onClick={handlePrint}
            disabled={busy !== null}
            className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-60"
          >
            <Printer className="h-4 w-4" /> Print Sticker
          </button>
        </div>
      </div>
    </div>
  );
}
