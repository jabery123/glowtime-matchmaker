import { describe, expect, it } from "vitest";
import {
  checkWindows,
  isValidDay,
  dayPlan,
  daysBetween,
  jalaliMonth,
  jalaliOf,
  otherMonth,
  parseClock,
  timeOffProblem,
  workMinutes,
} from "@/lib/schedule-rules";

describe("checkWindows", () => {
  it("sorts valid windows", () => {
    expect(
      checkWindows([
        { start: 900, end: 1200 },
        { start: 540, end: 780 },
      ]),
    ).toEqual({
      ok: true,
      windows: [
        { start: 540, end: 780 },
        { start: 900, end: 1200 },
      ],
    });
  });
  it("names the problem", () => {
    expect(checkWindows([{ start: 600, end: 600 }])).toEqual({ ok: false, problem: "order" });
    expect(checkWindows([{ start: -5, end: 600 }])).toEqual({ ok: false, problem: "range" });
    expect(checkWindows([{ start: 600, end: 1445 }])).toEqual({ ok: false, problem: "range" });
    expect(checkWindows([{ start: 601, end: 700 }])).toEqual({ ok: false, problem: "grid" });
    expect(
      checkWindows([
        { start: 540, end: 800 },
        { start: 780, end: 900 },
      ]),
    ).toEqual({
      ok: false,
      problem: "overlap",
    });
  });
  it("lets one window end where the next starts", () => {
    expect(
      checkWindows([
        { start: 540, end: 780 },
        { start: 780, end: 900 },
      ]).ok,
    ).toBe(true);
  });
});

describe("parseClock", () => {
  it("reads Latin and Persian clock times", () => {
    expect(parseClock("9")).toBe(540);
    expect(parseClock("09:30")).toBe(570);
    expect(parseClock("۱۸:۴۵")).toBe(1125);
    expect(parseClock("24")).toBe(1440);
  });
  it("rejects anything else", () => {
    expect(parseClock("")).toBeNull();
    expect(parseClock("9:75")).toBeNull();
    expect(parseClock("25")).toBeNull();
    expect(parseClock("24:30")).toBeNull();
  });
});

describe("dayPlan", () => {
  // 2026-12-12 is a Saturday (weekday 6).
  const weekly = [{ weekday: 6, start: 540, end: 1080 }];
  it("uses weekly hours when the date has none of its own", () => {
    expect(dayPlan("2026-12-12", weekly, [], []).kind).toBe("weekly");
  });
  it("lets hours of a date replace the weekly ones", () => {
    const plan = dayPlan("2026-12-12", weekly, [{ day: "2026-12-12", start: 600, end: 720 }], []);
    expect(plan).toMatchObject({ kind: "date", windows: [{ start: 600, end: 720 }] });
  });
  it("closes a day with no hours or an all-day absence", () => {
    expect(dayPlan("2026-12-13", weekly, [], []).kind).toBe("closed");
    const off = [{ id: "x", day: "2026-12-12", start: 0, end: 1440, reason: "" }];
    expect(dayPlan("2026-12-12", weekly, [], off).kind).toBe("closed");
  });
  it("takes partial time off out of the working minutes", () => {
    const off = [{ id: "x", day: "2026-12-12", start: 720, end: 780, reason: "" }];
    expect(workMinutes(dayPlan("2026-12-12", weekly, [], off))).toBe(540 - 60);
  });
});

describe("time off", () => {
  it("covers every date of a range", () => {
    expect(daysBetween("2026-12-30", "2027-01-02")).toEqual([
      "2026-12-30",
      "2026-12-31",
      "2027-01-01",
      "2027-01-02",
    ]);
  });
  it("names the problem of an entry", () => {
    const ok = { from: "2026-12-20", to: "2026-12-22", start: 0, end: 1440, reason: "سفر" };
    expect(timeOffProblem(ok)).toBeNull();
    expect(timeOffProblem({ ...ok, to: "2026-12-19" })).toBe("dates");
    expect(timeOffProblem({ ...ok, to: "2027-03-30" })).toBe("too_long");
    expect(timeOffProblem({ ...ok, start: 600, end: 540 })).toBe("hours");
    expect(timeOffProblem({ ...ok, reason: "x".repeat(121) })).toBe("reason");
  });
});

describe("Jalali month", () => {
  it("reads the Jalali date", () => {
    // 2026-03-21 is 1 Farvardin 1405.
    expect(jalaliOf("2026-03-21")).toEqual({ year: 1405, month: 1, day: 1 });
  });
  it("lists every date of the month with the Saturday offset", () => {
    const month = jalaliMonth("2026-04-05");
    expect(month.first).toBe("2026-03-21");
    expect(month.days).toHaveLength(31);
    expect(month.last).toBe("2026-04-20");
    // 2026-03-21 is a Saturday: no empty cells.
    expect(month.lead).toBe(0);
  });
  it("moves to the next and previous month", () => {
    expect(otherMonth("2026-04-05", 1)).toBe("2026-04-21");
    expect(otherMonth("2026-04-05", -1)).toBe(jalaliMonth("2026-03-20").first);
  });
});

describe("integration edge cases", () => {
  it("counts overlapping absences only once", () => {
    const off = [
      { id: "a", day: "2026-12-12", start: 600, end: 720, reason: "" },
      { id: "b", day: "2026-12-12", start: 660, end: 780, reason: "" },
    ];
    expect(
      workMinutes(dayPlan("2026-12-12", [{ weekday: 6, start: 540, end: 1080 }], [], off)),
    ).toBe(360);
  });
  it("rejects impossible dates instead of normalising or crashing", () => {
    expect(isValidDay("2026-02-30")).toBe(false);
    expect(isValidDay("2026-13-01")).toBe(false);
    expect(isValidDay("2028-02-29")).toBe(true);
    expect(daysBetween("2026-13-01", "2027-01-01")).toEqual([]);
    expect(
      timeOffProblem({ from: "2026-02-30", to: "2026-03-01", start: 0, end: 1440, reason: "" }),
    ).toBe("dates");
  });
});
