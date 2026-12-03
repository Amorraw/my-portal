// One sign-in for all of My Portal.
//
// The account lives in the API (apps/server). The portal reaches it at /api on
// its own origin, so the session cookie it gets is the one every space, every
// widget and the embedded Personal Finance app use: you sign in (or sign up)
// once, here, and the rest follows.
//
// On your own computer (`npm run dev`) the API runs as a local demo: the portal
// signs in to the demo account by itself and sign-up is not offered.
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";

export interface PortalUser {
  id: string;
  email: string;
  firstName?: string;
  lastName?: string;
  demoProfileIndex?: number | null;
}

export interface AuthConfig {
  localDemo: boolean;
  signUp: boolean;
}

export type AuthState =
  | { status: "loading" }
  | { status: "signed-in"; user: PortalUser; config: AuthConfig }
  | { status: "signed-out"; config: AuthConfig }
  | { status: "offline" };

async function call<T>(path: string, init?: RequestInit): Promise<{ ok: boolean; status: number; body: T | null; json: boolean }> {
  const res = await fetch(`/api${path}`, {
    credentials: "include",
    ...init,
    headers: { Accept: "application/json", ...(init?.body ? { "Content-Type": "application/json" } : {}), ...init?.headers },
  });
  const json = (res.headers.get("content-type") || "").includes("application/json");
  return { ok: res.ok, status: res.status, body: json ? await res.json().catch(() => null) : null, json };
}

/** Works out who is signed in, signing in to the local demo when that is what the API offers. */
export async function resolveAuth(): Promise<AuthState> {
  try {
    const cfg = await call<AuthConfig>("/auth/config");
    // The dev proxy answers with an empty or HTML error page when the API is not running.
    if (!cfg.json) return { status: "offline" };
    const config: AuthConfig = cfg.ok && cfg.body ? cfg.body : { localDemo: false, signUp: true };
    const me = await call<{ user: PortalUser }>("/auth/me");
    if (me.ok && me.body?.user) return { status: "signed-in", user: me.body.user, config };
    if (config.localDemo) {
      const local = await call<{ user: PortalUser }>("/auth/local-session", { method: "POST" });
      if (local.ok && local.body?.user) return { status: "signed-in", user: local.body.user, config };
    }
    return { status: "signed-out", config };
  } catch {
    return { status: "offline" };
  }
}

interface AuthApi {
  state: AuthState;
  refresh: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (fields: { email: string; password: string; firstName: string; lastName: string }) => Promise<void>;
  signOut: () => Promise<void>;
}

const Ctx = createContext<AuthApi | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ status: "loading" });
  const refresh = useCallback(async () => setState(await resolveAuth()), []);
  useEffect(() => { void refresh(); }, [refresh]);

  const send = async (path: string, body: unknown) => {
    const r = await call<{ user?: PortalUser; message?: string }>(path, { method: "POST", body: JSON.stringify(body) });
    if (!r.ok) throw new Error(r.body?.message || (r.json ? `Request failed (${r.status})` : "The account service is not running."));
    await refresh();
  };

  const api: AuthApi = {
    state,
    refresh,
    signIn: (email, password) => send("/auth/login", { email, password }),
    signUp: fields => send("/auth/register", fields),
    signOut: async () => { await call("/auth/logout", { method: "POST" }); await refresh(); },
  };
  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthApi {
  const v = useContext(Ctx);
  if (!v) throw new Error("useAuth outside AuthProvider");
  return v;
}

export const displayName = (u: PortalUser) => [u.firstName, u.lastName].filter(Boolean).join(" ") || u.email;
