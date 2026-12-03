import { describe, it, expect } from "vitest";
import { windowStarts, buildWindows, fiveYearTicks, windowLabel } from "../utils/projectionWindows";

describe("windowStarts", () => {
  it("chunks evenly when the count is a multiple of the size", () => {
    expect(windowStarts(30, 10)).toEqual([0, 10, 20]);
  });

  it("leaves a shorter final window when it doesn't divide evenly", () => {
    expect(windowStarts(28, 10)).toEqual([0, 10, 20]);
  });

  it("returns a single window when there is less than one full window", () => {
    expect(windowStarts(5, 10)).toEqual([0]);
  });

  it("returns nothing for an empty projection", () => {
    expect(windowStarts(0, 10)).toEqual([]);
  });
});

describe("buildWindows", () => {
  it("pairs each window with its calendar year range", () => {
    const years = Array.from({ length: 28 }, (_, i) => 2026 + i); // 2026..2053
    const windows = buildWindows(years, 10);
    expect(windows).toEqual([
      { start: 0, end: 9, startYear: 2026, endYear: 2035 },
      { start: 10, end: 19, startYear: 2036, endYear: 2045 },
      { start: 20, end: 27, startYear: 2046, endYear: 2053 }, // shorter final window: 8 years
    ]);
  });

  it("is a single window when the whole span fits in one", () => {
    const years = [2026, 2027, 2028, 2029, 2030];
    expect(buildWindows(years, 10)).toEqual([{ start: 0, end: 4, startYear: 2026, endYear: 2030 }]);
  });
});

describe("fiveYearTicks", () => {
  it("marks every 5 years and always includes the end year", () => {
    expect(fiveYearTicks(2026, 2035)).toEqual([2026, 2031, 2035]); // last gap is 4 years, not 5
  });

  it("does not duplicate the end year when it already lands on the 5-year grid", () => {
    expect(fiveYearTicks(2026, 2036)).toEqual([2026, 2031, 2036]);
  });

  it("adds one tick for a partial final window shorter than 5 years", () => {
    expect(fiveYearTicks(2046, 2053)).toEqual([2046, 2051, 2053]);
  });

  it("handles a span shorter than 5 years", () => {
    expect(fiveYearTicks(2026, 2030)).toEqual([2026, 2030]);
  });

  it("handles a single-year span", () => {
    expect(fiveYearTicks(2026, 2026)).toEqual([2026]);
  });
});

describe("windowLabel", () => {
  it("shows a range", () => {
    expect(windowLabel({ start: 0, end: 9, startYear: 2026, endYear: 2035 })).toBe("2026–2035");
  });

  it("shows a single year when the window holds just one", () => {
    expect(windowLabel({ start: 0, end: 0, startYear: 2026, endYear: 2026 })).toBe("2026");
  });
});
