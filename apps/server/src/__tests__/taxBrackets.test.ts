import { FEDERAL_BRACKETS_2024, PROVINCIAL_BRACKETS_2024 } from "../utils/taxPlanner";
import { FEDERAL_BRACKETS, PROV } from "../routes/income";

// Upper limits of each bracket, from CRA "Tax rates and income brackets for
// individuals – all years" (2024). Checked October 2026.
const limits = (table: Array<{ limit: number }>) => table.map(b => b.limit);

describe("2024 brackets match the CRA", () => {
  it("federal", () => {
    expect(limits(FEDERAL_BRACKETS_2024)).toEqual([55867, 111733, 173205, 246752, Infinity]);
  });

  it("British Columbia (incl. 14.7% fifth bracket)", () => {
    expect(limits(PROVINCIAL_BRACKETS_2024.BC)).toEqual([47937, 95875, 110076, 133664, 181232, 252752, Infinity]);
    expect(PROVINCIAL_BRACKETS_2024.BC[4].rate).toBe(14.7);
  });

  it("Manitoba", () => {
    expect(limits(PROVINCIAL_BRACKETS_2024.MB)).toEqual([47000, 100000, Infinity]);
  });

  it("New Brunswick", () => {
    expect(limits(PROVINCIAL_BRACKETS_2024.NB)).toEqual([49958, 99916, 185064, Infinity]);
    expect(PROVINCIAL_BRACKETS_2024.NB.map(b => b.rate)).toEqual([9.4, 14, 16, 19.5]);
  });

  it("Newfoundland and Labrador (8 brackets, top 21.8%)", () => {
    expect(limits(PROVINCIAL_BRACKETS_2024.NL)).toEqual([43198, 86395, 154244, 215943, 275870, 551739, 1103478, Infinity]);
    expect(PROVINCIAL_BRACKETS_2024.NL[PROVINCIAL_BRACKETS_2024.NL.length - 1].rate).toBe(21.8);
  });

  it("Saskatchewan", () => {
    expect(limits(PROVINCIAL_BRACKETS_2024.SK)).toEqual([52057, 148734, Infinity]);
  });

  it("Yukon", () => {
    expect(limits(PROVINCIAL_BRACKETS_2024.YT)).toEqual([55867, 111733, 173205, 500000, Infinity]);
  });
});

describe("paycheck calculator uses the same brackets as the tax planner", () => {
  it("federal", () => {
    expect(FEDERAL_BRACKETS.map(b => b.max)).toEqual(limits(FEDERAL_BRACKETS_2024));
    expect(FEDERAL_BRACKETS.map(b => b.rate * 100)).toEqual(FEDERAL_BRACKETS_2024.map(b => expect.closeTo(b.rate, 6)));
  });

  it("every province and territory", () => {
    expect(Object.keys(PROV).sort()).toEqual(Object.keys(PROVINCIAL_BRACKETS_2024).sort());
    for (const [code, p] of Object.entries(PROV)) {
      expect(p.brackets.map(b => b.max)).toEqual(limits(PROVINCIAL_BRACKETS_2024[code]));
      expect(p.brackets[0].min).toBe(0);
    }
  });
});
