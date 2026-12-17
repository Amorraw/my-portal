import { describe, expect, it } from "vitest";
import { financeAppUrl } from "./desktop";

const DEV = "http://localhost:5173";
const DESKTOP = { financeAppUrl: "http://127.0.0.1:51000/", dataDir: "C:/data" };

describe("financeAppUrl", () => {
  it("uses the saved address, else the default, in a browser", () => {
    expect(financeAppUrl(undefined, DEV, undefined)).toBe(DEV);
    expect(financeAppUrl("https://finance.example.org", DEV, undefined)).toBe("https://finance.example.org");
    expect(financeAppUrl("http://localhost:5999", DEV, undefined)).toBe("http://localhost:5999");
  });

  it("uses the built-in finance app in the desktop app", () => {
    expect(financeAppUrl(undefined, DEV, DESKTOP)).toBe(DESKTOP.financeAppUrl);
    expect(financeAppUrl("http://localhost:5173", DEV, DESKTOP)).toBe(DESKTOP.financeAppUrl);
    expect(financeAppUrl("http://127.0.0.1:5173/", DEV, DESKTOP)).toBe(DESKTOP.financeAppUrl);
  });

  it("keeps a saved address on another computer in the desktop app", () => {
    expect(financeAppUrl("https://finance.example.org", DEV, DESKTOP)).toBe("https://finance.example.org");
  });
});
