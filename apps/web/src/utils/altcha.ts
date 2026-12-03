// Helpers for the Altcha proof-of-work widget used by the public Contact form.

/**
 * What `<altcha-widget>` puts in `event.detail` for its `statechange` event
 * (altcha 3.x: `dispatch("statechange", { payload, state })`). `state` is one of
 * "unverified" | "verifying" | "verified" | "code" | "error" | "expired", and
 * `payload` is the base64 solution to send to the server once verified.
 *
 * There is no `verified` boolean — an earlier version of the Contact page
 * checked `detail.verified`, which is always undefined, so a visitor could
 * tick the box, see "Verified", and still be told to complete the verification.
 */
export interface AltchaStateDetail {
  state?: string;
  payload?: string | null;
}

/**
 * The solution payload to submit, or null while the widget is not in the
 * "verified" state (unverified, verifying, expired, errored, or no detail).
 */
export function payloadFromStateChange(detail: AltchaStateDetail | null | undefined): string | null {
  if (detail?.state === "verified" && typeof detail.payload === "string" && detail.payload) {
    return detail.payload;
  }
  return null;
}
