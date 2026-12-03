import { describe, it, expect } from "vitest";
import { pageRange, describeRange } from "../utils/pagination";

describe("pageRange", () => {
  it("first page", () => expect(pageRange(1, 15, 38)).toEqual({ from: 1, to: 15 }));
  it("middle page", () => expect(pageRange(2, 15, 38)).toEqual({ from: 16, to: 30 }));
  it("last, partial page ends at the total", () => expect(pageRange(3, 15, 38)).toEqual({ from: 31, to: 38 }));
  it("exactly one full page", () => expect(pageRange(1, 15, 15)).toEqual({ from: 1, to: 15 }));
  it("no rows", () => expect(pageRange(1, 15, 0)).toEqual({ from: 0, to: 0 }));
});

describe("describeRange", () => {
  it("formats the visible range", () => expect(describeRange(2, 15, 38)).toBe("Showing 16–30 of 38"));
  it("formats a single row", () => expect(describeRange(1, 15, 1)).toBe("Showing 1–1 of 1"));
});
