import { describe, expect, it } from "vitest";
import { fromDateKey, shiftDateKey, toDateKey } from "./journalService";

describe("date keys", () => {
  it("formats a local date as YYYY-MM-DD", () => {
    expect(toDateKey(new Date(2026, 0, 5, 23, 59))).toBe("2026-01-05");
  });

  it("round-trips through fromDateKey", () => {
    expect(toDateKey(fromDateKey("2026-12-07"))).toBe("2026-12-07");
  });

  it("moves across months and years", () => {
    expect(shiftDateKey("2026-01-31", 1)).toBe("2026-02-01");
    expect(shiftDateKey("2026-01-01", -1)).toBe("2025-12-31");
    expect(shiftDateKey("2028-02-28", 1)).toBe("2028-02-29");
  });

  it("moves one calendar day across daylight-saving changes", () => {
    // New York's clocks change on 8 March and 1 November 2026.
    const offset = (day: number) => new Date(2026, 2, day).getTimezoneOffset();
    expect(offset(7)).not.toBe(offset(9));

    expect(shiftDateKey("2026-03-08", 1)).toBe("2026-03-09");
    expect(shiftDateKey("2026-03-09", -1)).toBe("2026-03-08");
    expect(shiftDateKey("2026-11-01", 1)).toBe("2026-11-02");
    expect(shiftDateKey("2026-11-02", -1)).toBe("2026-11-01");
  });
});
