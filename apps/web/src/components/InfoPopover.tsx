// An accessible replacement for a `title` tooltip.
//
// `title` is unreachable by keyboard, absent on touch, unstyleable and slow to
// appear. This is the WAI-ARIA disclosure pattern instead: a real <button> —
// so Enter, Space, Tab and screen-reader button semantics all come free — that
// controls a panel, plus hover and focus for mouse and keyboard parity.

import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  isDismissKey,
  nextPopoverState,
  panelPlacement,
  popoverIds,
  type PopoverPlacement,
} from "../utils/popoverState";

interface InfoPopoverProps {
  /** Unique within the page; used to build the element ids. */
  id: string;
  /** What the hint explains, e.g. "Account Assets". Used for the button's name. */
  label: string;
  /** The hint itself. */
  text?: string;
  /** Structured content instead of `text` (used by ExplainNumber). Use inline elements: the panel is a <span>. */
  children?: ReactNode;
  /** Accessible name for the trigger. Defaults to `What "<label>" includes`. */
  ariaLabel?: string;
  /**
   * Width of the panel in px. Also used to decide which edge to anchor to, so
   * the two can't drift apart.
   */
  width?: number;
}

export default function InfoPopover({ id, label, text, children, ariaLabel, width = 230 }: InfoPopoverProps) {
  const [{ open }, setState] = useState({ open: false, pinned: false });
  const wrapRef = useRef<HTMLSpanElement>(null);
  const [placement, setPlacement] = useState<PopoverPlacement>({ offsetY: 6, align: "start" });
  const { triggerId, panelId } = popoverIds(id);

  const act = (action: Parameters<typeof nextPopoverState>[2]) =>
    setState(s => nextPopoverState(s.open, s.pinned, action));

  // Measure on open rather than on mount: the row wraps at narrow widths and
  // the card the trigger sits in can move between opens.
  useEffect(() => {
    if (!open) return;
    const wrap = wrapRef.current;
    if (!wrap) return;
    const rect = wrap.getBoundingClientRect();
    // The row the trigger belongs to, so the panel clears it instead of
    // covering the metric in the next card along.
    const boundaryEl = wrap.closest<HTMLElement>("[data-popover-boundary]");
    setPlacement(
      panelPlacement({
        trigger: { left: rect.left, right: rect.right, bottom: rect.bottom },
        boundary: boundaryEl ? { bottom: boundaryEl.getBoundingClientRect().bottom } : null,
        viewportWidth: window.innerWidth,
        panelWidth: width,
      })
    );
  }, [open, width]);

  // Escape closes, and returns focus to the trigger — the user's place in the
  // tab order must not be lost.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (!isDismissKey(e.key)) return;
      e.stopPropagation();
      act("dismiss");
      wrapRef.current?.querySelector<HTMLButtonElement>("button")?.focus();
    };
    const onOutside = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) act("dismiss");
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onOutside);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onOutside);
    };
  }, [open]);

  return (
    <span
      ref={wrapRef}
      style={{ position: "relative", display: "inline-flex", verticalAlign: "middle" }}
      onMouseEnter={() => act("pointer-enter")}
      onMouseLeave={() => act("pointer-leave")}
    >
      <button
        type="button"
        id={triggerId}
        // The panel is the description, so assistive tech reads the hint with
        // the button rather than requiring the user to open it first.
        aria-describedby={open ? panelId : undefined}
        aria-controls={panelId}
        aria-expanded={open}
        aria-label={ariaLabel ?? `What "${label}" includes`}
        onClick={() => act("toggle")}
        onFocus={() => act("focus")}
        onBlur={() => act("blur")}
        style={{
          width: 16,
          height: 16,
          padding: 0,
          marginLeft: 5,
          borderRadius: "50%",
          border: "1px solid var(--border, #d1d5db)",
          background: open ? "var(--primary, #2563eb)" : "transparent",
          color: open ? "#fff" : "var(--text-light, #6b7280)",
          fontSize: "0.6rem",
          fontWeight: 700,
          lineHeight: 1,
          cursor: "pointer",
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        i
      </button>

      <span
        id={panelId}
        role="note"
        // Kept in the DOM so aria-describedby always resolves; hidden from both
        // assistive tech and sighted users while closed.
        hidden={!open}
        style={{
          position: "absolute",
          top: `calc(100% + ${placement.offsetY}px)`,
          left: placement.align === "start" ? 0 : "auto",
          right: placement.align === "end" ? 0 : "auto",
          zIndex: 40,
          width,
          padding: "8px 10px",
          background: "var(--bg-card, #fff)",
          color: "var(--text, #111827)",
          border: "1px solid var(--border, #e5e7eb)",
          borderRadius: 6,
          boxShadow: "0 4px 14px rgba(0,0,0,0.12)",
          fontSize: "0.72rem",
          fontWeight: 400,
          lineHeight: 1.45,
          textTransform: "none",
          letterSpacing: "normal",
          whiteSpace: "normal",
        }}
      >
        {children ?? text}
      </span>
    </span>
  );
}
