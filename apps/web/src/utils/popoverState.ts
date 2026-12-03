// Interaction logic for InfoPopover, kept pure so it can be tested.
//
// `title` attributes are unreachable by keyboard and invisible on touch, so the
// scope hints on the Accounts summary cards were effectively mouse-only. This
// replaces them with a disclosure button whose panel opens on click, on Enter /
// Space (native button behaviour) and on hover, and closes on Escape, on blur
// and on an outside click.

export type PopoverAction =
  | "toggle" // click or Enter/Space on the trigger
  | "pointer-enter"
  | "pointer-leave"
  | "focus"
  | "blur"
  | "dismiss"; // Escape, or a click outside

/**
 * Next open state.
 *
 * `toggle` is deliberately the only action that can close an already-open
 * panel by re-opening intent: a pointer-leave must NOT close a panel the user
 * opened by clicking, or the hint vanishes the moment they move the mouse
 * toward it. So a click "pins" the panel — tracked by the caller — and hover
 * only governs unpinned panels.
 */
export function nextPopoverState(
  open: boolean,
  pinned: boolean,
  action: PopoverAction,
): { open: boolean; pinned: boolean } {
  switch (action) {
    case "toggle":
      // Clicking an open, pinned panel closes it; otherwise pin it open.
      return open && pinned ? { open: false, pinned: false } : { open: true, pinned: true };
    case "pointer-enter":
    case "focus":
      return { open: true, pinned };
    case "pointer-leave":
    case "blur":
      // Never yank a pinned panel out from under the user.
      return pinned ? { open, pinned } : { open: false, pinned: false };
    case "dismiss":
      return { open: false, pinned: false };
    default:
      return { open, pinned };
  }
}

/** Escape is the standard dismissal for a transient overlay (WAI-ARIA APG). */
export function isDismissKey(key: string): boolean {
  return key === "Escape" || key === "Esc";
}

/**
 * Stable, unique ids for the trigger/panel pair so `aria-controls` and
 * `aria-describedby` can point at real elements.
 */
export function popoverIds(key: string): { triggerId: string; panelId: string } {
  const slug = key
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return { triggerId: `info-trigger-${slug}`, panelId: `info-panel-${slug}` };
}

// ── Placement ─────────────────────────────────────────────────────────────────

export interface PopoverPlacementInput {
  /** Trigger box in viewport coordinates. */
  trigger: { left: number; right: number; bottom: number };
  /**
   * Box the panel should clear before it starts, in viewport coordinates —
   * typically the row the trigger sits in. Null anchors straight to the trigger.
   */
  boundary: { bottom: number } | null;
  viewportWidth: number;
  panelWidth: number;
  /** Space between what the panel clears and the panel itself. */
  gap?: number;
  /** Keep this far from the viewport edge. */
  margin?: number;
}

export interface PopoverPlacement {
  /** Pixels below the trigger's own bottom edge. */
  offsetY: number;
  /** Which edge the panel is anchored to. */
  align: "start" | "end";
}

/**
 * Where to put the panel.
 *
 * Two problems, both seen on the deployed Accounts page:
 *
 * 1. The panel dropped from the trigger, which sits on the *label* line of a
 *    summary card, so it covered the neighbouring card's figure — the Accounts
 *    count became unreadable while a hint was open. Clearing the whole row
 *    instead means the panel overlays the content below the row, never another
 *    metric.
 * 2. `left: 0` always. On the rightmost card that runs the panel off-screen.
 *
 * Flipping to the end edge is skipped when it would push the panel off the LEFT
 * instead — with a panel wider than the space available, overflowing right is
 * the lesser evil because the start of the sentence stays readable.
 */
export function panelPlacement(input: PopoverPlacementInput): PopoverPlacement {
  const { trigger, boundary, viewportWidth, panelWidth } = input;
  const gap = input.gap ?? 6;
  const margin = input.margin ?? 8;

  // Never pull the panel UP into the trigger, even if the boundary is reported
  // above it (a stale or mis-measured rect must not make the panel overlap).
  const clearance = boundary ? Math.max(0, boundary.bottom - trigger.bottom) : 0;

  const overflowsRight = trigger.left + panelWidth + margin > viewportWidth;
  const fitsWhenFlipped = trigger.right - panelWidth >= margin;

  return {
    offsetY: clearance + gap,
    align: overflowsRight && fitsWhenFlipped ? "end" : "start",
  };
}
