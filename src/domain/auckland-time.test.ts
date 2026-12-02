import { describe, expect, it } from "vitest";
import { aucklandCalendarDay, aucklandDateTimeInput, parseAucklandDateTimeInput } from "./auckland-time";

describe("Auckland time inputs", () => {
  it.each([
    ["2026-12-01T23:36:00.000Z", "2026-12-02T12:36"],
    ["2026-06-01T12:01:00.000Z", "2026-06-02T00:01"],
    ["2026-09-26T14:00:00.000Z", "2026-09-27T03:00"],
  ])("round trips %s as %s", (iso, local) => {
    expect(aucklandDateTimeInput(iso)).toBe(local);
    expect(parseAucklandDateTimeInput(local).toISOString()).toBe(iso);
  });

  it.each(["2026-09-27T02:30", "2026-04-05T02:30", "2026-02-30T12:00"])("rejects invalid or ambiguous wall time %s", (local) => {
    expect(() => parseAucklandDateTimeInput(local)).toThrow(/Auckland/);
  });

  it("uses the Auckland calendar day before rolling into the next week", () => {
    const day = aucklandCalendarDay(new Date("2026-12-04T23:00:00Z"));
    expect(day.getUTCDay()).toBe(6);
    expect(day.toISOString()).toBe("2026-12-05T00:00:00.000Z");
  });
});
