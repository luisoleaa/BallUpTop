"use client";

// Fixed-position toast for the app-store's current `toast` message.
import { useApp } from "@/lib/app-store";
import { Icon } from "./Icon";

export function Toast() {
  const { toast } = useApp();
  return (
    // Stays mounted (rather than returning null with nothing to show) so
    // screen readers treat each new message as a mutation of a region
    // they're already watching, not a region appearing from nowhere --
    // the latter is unreliably announced.
    <div
      role="status"
      aria-live="polite"
      aria-atomic="true"
      style={{
        position: "fixed",
        bottom: "calc(32px + env(safe-area-inset-bottom))",
        left: 0,
        right: 0,
        zIndex: 200,
        display: "flex",
        justifyContent: "center",
        pointerEvents: "none",
      }}
    >
      {toast && (
        <div
          // Keyed on the toast's id (unique even for repeated text, see
          // app-store.tsx's showToast) so two consecutive identical
          // messages still force React to remove and re-insert this node
          // -- a same-text update alone wouldn't touch the DOM, and an
          // aria-live region only announces on an actual mutation.
          key={toast.id}
          className="rm-toast"
          style={{
            background: "var(--text)",
            color: "var(--bg)",
            padding: "12px 20px",
            borderRadius: 99,
            fontSize: 14.5,
            fontWeight: 700,
            fontFamily: "inherit",
            display: "flex",
            alignItems: "center",
            gap: 8,
            boxShadow: "0 8px 24px rgba(0,0,0,0.3)",
          }}
        >
          <Icon name="check" size={17} stroke="var(--bg)" sw={3} />
          {toast.message}
        </div>
      )}
    </div>
  );
}
