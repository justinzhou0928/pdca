import { describe, expect, it } from "vitest";
import { buildRRuleText, occurrencesBetween } from "./recurrence-service.js";

describe("timezone-aware recurrence rules", () => {
  it("keeps local wall-clock time across DST and ignores the host timezone", () => {
    const previous = process.env.TZ;
    process.env.TZ = "UTC";
    try {
      const timezone = "America/New_York";
      const dtstart = new Date("2026-03-07T14:00:00.000Z");
      const rrule = buildRRuleText({ freq: "DAILY", count: 4 }, dtstart, timezone);
      const occurrences = occurrencesBetween(
        { dtstart, rrule, timezone },
        new Date("2026-03-07T00:00:00.000Z"),
        new Date("2026-03-11T00:00:00.000Z"),
      ).map((date) => date.toISOString());
      expect(occurrences).toEqual([
        "2026-03-07T14:00:00.000Z",
        "2026-03-08T13:00:00.000Z",
        "2026-03-09T13:00:00.000Z",
        "2026-03-10T13:00:00.000Z",
      ]);
    } finally {
      process.env.TZ = previous;
    }
  });

  it("supports explicit weekly, monthly and UNTIL inputs", () => {
    const timezone = "Asia/Shanghai";
    const dtstart = new Date("2026-01-01T01:00:00.000Z");
    const weekly = buildRRuleText(
      { freq: "WEEKLY", weekdays: ["MO", "WE"], interval: 1, count: 3 },
      dtstart,
      timezone,
    );
    expect(weekly).toContain("FREQ=WEEKLY");
    expect(weekly).toContain("BYDAY=MO,WE");
    expect(weekly).toContain("COUNT=3");

    const monthly = buildRRuleText(
      { freq: "MONTHLY", monthDay: 15, until: new Date("2026-04-01T00:00:00.000Z").getTime() },
      dtstart,
      timezone,
    );
    expect(monthly).toContain("BYMONTHDAY=15");
    expect(monthly).toContain("UNTIL=20260401T000000Z");
    const dates = occurrencesBetween(
      { dtstart, rrule: monthly, timezone },
      new Date("2026-01-01T00:00:00.000Z"),
      new Date("2026-05-01T00:00:00.000Z"),
    );
    expect(dates.map((date) => date.toISOString())).toEqual([
      "2026-01-15T01:00:00.000Z",
      "2026-02-15T01:00:00.000Z",
      "2026-03-15T01:00:00.000Z",
    ]);
  });
});
