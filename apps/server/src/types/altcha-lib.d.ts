// altcha-lib's classic v1 API (challenge/salt/signature — the shape the
// <altcha-widget> auto-detects) lives at the "altcha-lib/v1" subpath; its
// default export is a different, newer v2 protocol. Types for this subpath
// exist in the package but only under its "exports" map, which the project's
// `moduleResolution: "node"` cannot see. Node's own require() resolves the
// real module fine at runtime via the "require" condition in package.json —
// this declaration only satisfies the type checker, scoped to the two
// functions routes/contact.ts actually uses.
declare module "altcha-lib/v1" {
  export interface ChallengeOptions {
    algorithm?: "SHA-1" | "SHA-256" | "SHA-512";
    expires?: Date;
    hmacKey: string;
    maxnumber?: number;
    maxNumber?: number;
    number?: number;
    params?: Record<string, string>;
    salt?: string;
    saltLength?: number;
  }

  export interface Challenge {
    algorithm: string;
    challenge: string;
    maxnumber?: number;
    salt: string;
    signature: string;
  }

  export function createChallenge(options: ChallengeOptions): Promise<Challenge>;
  export function verifySolution(
    payload: string | Record<string, unknown>,
    hmacKey: string,
    checkExpires?: boolean
  ): Promise<boolean>;
}
