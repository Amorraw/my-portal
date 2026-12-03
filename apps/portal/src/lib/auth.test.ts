import { afterEach, describe, expect, it, vi } from "vitest";
import { resolveAuth } from "./auth";

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

/** A fake API: path → response, recording the calls made. */
function fakeApi(routes: Record<string, () => Response>) {
  const calls: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const key = `${init?.method || "GET"} ${url}`;
    calls.push(key);
    const r = routes[key];
    if (!r) throw new TypeError("fetch failed");
    return r();
  }));
  return calls;
}

afterEach(() => vi.unstubAllGlobals());

describe("one sign-in for the portal", () => {
  it("signs in to the local demo by itself, with no sign-up", async () => {
    const calls = fakeApi({
      "GET /api/auth/config": () => json(200, { localDemo: true, signUp: false }),
      "GET /api/auth/me": () => json(401, { user: null }),
      "POST /api/auth/local-session": () => json(200, { user: { id: "1", email: "demo@example.com" } }),
    });
    const s = await resolveAuth();
    expect(s).toMatchObject({ status: "signed-in", user: { id: "1" }, config: { localDemo: true, signUp: false } });
    expect(calls).toContain("POST /api/auth/local-session");
  });

  it("reuses an existing session without signing in again", async () => {
    const calls = fakeApi({
      "GET /api/auth/config": () => json(200, { localDemo: true, signUp: false }),
      "GET /api/auth/me": () => json(200, { user: { id: "7", email: "a@example.com" } }),
    });
    expect(await resolveAuth()).toMatchObject({ status: "signed-in", user: { id: "7" } });
    expect(calls).not.toContain("POST /api/auth/local-session");
  });

  it("asks a hosted visitor to sign in or sign up", async () => {
    fakeApi({
      "GET /api/auth/config": () => json(200, { localDemo: false, signUp: true }),
      "GET /api/auth/me": () => json(401, { user: null }),
    });
    expect(await resolveAuth()).toEqual({ status: "signed-out", config: { localDemo: false, signUp: true } });
  });

  it("reports the API as offline when it is not running", async () => {
    fakeApi({ "GET /api/auth/config": () => new Response("<html>502</html>", { status: 502, headers: { "content-type": "text/html" } }) });
    expect(await resolveAuth()).toEqual({ status: "offline" });
    fakeApi({});
    expect(await resolveAuth()).toEqual({ status: "offline" });
  });
});
