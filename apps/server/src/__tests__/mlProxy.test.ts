import { proxyML } from "../routes/ml";

const okResponse = (json: unknown) => ({ ok: true, status: 200, json: async () => json, text: async () => "" });
const errResponse = (status: number, text = "") => ({ ok: false, status, json: async () => ({}), text: async () => text });

describe("proxyML", () => {
  const realFetch = global.fetch;
  const realKey = process.env.ML_API_KEY;
  let fetchMock: jest.Mock;

  beforeEach(() => {
    fetchMock = jest.fn();
    global.fetch = fetchMock as unknown as typeof fetch;
    jest.useFakeTimers();
  });

  afterEach(() => {
    global.fetch = realFetch;
    if (realKey === undefined) delete process.env.ML_API_KEY;
    else process.env.ML_API_KEY = realKey;
    jest.useRealTimers();
  });

  it("sends the shared secret as X-ML-Key when ML_API_KEY is set", async () => {
    process.env.ML_API_KEY = "s3cret";
    fetchMock.mockResolvedValue(okResponse({ ok: 1 }));

    await expect(proxyML("/forecast", { a: 1 })).resolves.toEqual({ ok: 1 });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toMatch(/\/forecast$/);
    expect(init.headers["X-ML-Key"]).toBe("s3cret");
    expect(init.headers["Content-Type"]).toBe("application/json");
    expect(JSON.parse(init.body)).toEqual({ a: 1 });
  });

  it("omits the header entirely when ML_API_KEY is unset (local dev)", async () => {
    delete process.env.ML_API_KEY;
    fetchMock.mockResolvedValue(okResponse({}));

    await proxyML("/anomalies", {});

    expect(fetchMock.mock.calls[0][1].headers).not.toHaveProperty("X-ML-Key");
  });

  it("retries a transient 429 after a backoff, then succeeds", async () => {
    fetchMock.mockResolvedValueOnce(errResponse(429)).mockResolvedValueOnce(okResponse({ done: true }));

    const pending = proxyML("/forecast", {});
    await jest.advanceTimersByTimeAsync(3000);

    await expect(pending).resolves.toEqual({ done: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("gives up after the retry budget and surfaces the upstream status", async () => {
    fetchMock.mockResolvedValue(errResponse(429, "slow down"));

    const pending = proxyML("/forecast", {});
    const assertion = expect(pending).rejects.toMatchObject({ upstreamStatus: 429 });
    await jest.advanceTimersByTimeAsync(3000 + 6000);

    await assertion;
    expect(fetchMock).toHaveBeenCalledTimes(3); // first try + two retries
  });

  it("does not retry non-429 errors (e.g. a wrong key -> 401)", async () => {
    fetchMock.mockResolvedValue(errResponse(401, "Invalid or missing ML API key"));

    await expect(proxyML("/forecast", {})).rejects.toMatchObject({ upstreamStatus: 401 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("flags a network failure so callers can show a helpful message", async () => {
    fetchMock.mockRejectedValue(new Error("ECONNREFUSED"));

    await expect(proxyML("/forecast", {})).rejects.toMatchObject({ isNetworkError: true });
  });
});
