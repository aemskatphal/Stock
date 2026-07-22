import { forwardRef } from "react";

export type StickerData = {
  collegeName: string;
  collegeLogoUrl?: string | null;
  itemName: string;
  issuedTo: string;
  department?: string | null;
  issueSequenceCurrent: number;
  issueSequenceTotal: number;
  quantityIssued: number;
  remainingQuantity: number;
  issueDate: string;
  issuedBy: string;
  txnNumber?: string;
};

/**
 * Minimal printable issue sticker (~3in x 1.4in).
 * Shows only: ITEM name + Issue (current of total) + Remaining qty.
 */
export const IssueSticker = forwardRef<HTMLDivElement, { data: StickerData }>(
  function IssueSticker({ data }, ref) {
    return (
      <div
        ref={ref}
        className="issue-sticker"
        style={{
          width: "3.4in",
          padding: "0.18in",
          boxSizing: "border-box",
          background: "#ffffff",
          color: "#0a0a0a",
          fontFamily:
            "ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif",
          border: "1.5px solid #111",
          borderRadius: "6px",
          display: "flex",
          flexDirection: "column",
          gap: "8px",
        }}
      >
        {/* Item */}
        <div>
          <div
            style={{
              fontSize: "9px",
              fontWeight: 700,
              textTransform: "uppercase",
              letterSpacing: "0.08em",
              color: "#666",
            }}
          >
            Item
          </div>
          <div
            style={{
              fontSize: "20px",
              fontWeight: 800,
              lineHeight: 1.15,
              wordBreak: "break-word",
            }}
          >
            {data.itemName}
          </div>
        </div>

        {/* Issue / Remaining strip */}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            background: "#111",
            color: "#fff",
            padding: "8px 12px",
            borderRadius: "4px",
          }}
        >
          <div>
            <div style={{ fontSize: "9px", opacity: 0.8, textTransform: "uppercase", letterSpacing: "0.06em" }}>
              Issue
            </div>
            <div style={{ fontSize: "22px", fontWeight: 800, lineHeight: 1 }}>
              {data.issueSequenceCurrent} of {data.issueSequenceTotal}
            </div>
          </div>
          <div style={{ textAlign: "right" }}>
            <div style={{ fontSize: "9px", opacity: 0.8, textTransform: "uppercase", letterSpacing: "0.06em" }}>
              Remaining
            </div>
            <div style={{ fontSize: "22px", fontWeight: 800, lineHeight: 1 }}>
              {data.remainingQuantity}
            </div>
          </div>
        </div>
      </div>
    );
  },
);
