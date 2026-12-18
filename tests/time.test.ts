import { describe, expect, it } from "vitest";
import { frameSeconds, parseEnd, remainingSeconds, splitUnits, zonedToIso } from "@/lib/time";

const at = (iso: string) => Date.parse(iso);

describe("parseEnd", () => {
  it("resolves different offsets to the same instant", () => {
    const expected = at("2026-12-20T11:00:00Z");
    for (const input of [
      "2026-12-20T11:00:00Z",
      "2026-12-20T12:00:00+01:00",
      "2026-12-20T12:00+0100",
      "2026-12-20T06:00:00-05:00",
      "2026-12-20T16:30:00+05:30",
    ]) {
      expect(parseEnd(input), input).toBe(expected);
    }
  });

  it("accepts a plus sign that was decoded as a space", () => {
    expect(parseEnd("2026-12-20T12:00:00 01:00")).toBe(at("2026-12-20T11:00:00Z"));
  });

  it("rejects missing offsets, impossible dates and noise", () => {
    for (const input of [
      "", "soon", "2026-12-20", "2026-12-20T12:00:00", "2026-02-30T12:00:00Z", "2026-13-01T12:00:00Z",
      "2026-12-20T24:00:00Z", "2026-12-20T12:60:00Z", "2026-12-20T12:00:00+15:00", "1766232000",
    ]) {
      expect(parseEnd(input), input).toBeNull();
    }
  });

  it("handles leap days", () => {
    expect(parseEnd("2028-02-29T00:00:00Z")).toBe(at("2028-02-29T00:00:00Z"));
    expect(parseEnd("2027-02-29T00:00:00Z")).toBeNull();
  });
});

describe("remaining time", () => {
  it("splits into days, hours, minutes and seconds", () => {
    const left = remainingSeconds(at("2026-12-20T12:00:00Z"), at("2026-12-18T09:27:52Z"));
    expect(splitUnits(left, ["d", "h", "m", "s"])).toEqual([2, 2, 32, 8]);
  });

  it("carries hidden units over to the next smaller one", () => {
    const left = 2 * 86_400 + 2 * 3600 + 32 * 60 + 8;
    expect(splitUnits(left, ["h", "m", "s"])).toEqual([50, 32, 8]);
    expect(splitUnits(left, ["d", "m"])).toEqual([2, 152]);
    expect(splitUnits(left, ["s"])).toEqual([left]);
  });

  it("is 0 once the deadline is reached or over", () => {
    const end = at("2026-12-20T12:00:00Z");
    expect(remainingSeconds(end, end)).toBe(0);
    expect(remainingSeconds(end, end + 1)).toBe(0);
    expect(remainingSeconds(end, end + 86_400_000)).toBe(0);
  });

  it("does not report expiry before the deadline", () => {
    const end = at("2026-12-20T12:00:00Z");
    expect(remainingSeconds(end, end - 1)).toBe(1);
    expect(remainingSeconds(end, end - 1000)).toBe(1);
    expect(remainingSeconds(end, end - 1001)).toBe(2);
  });
});

describe("frameSeconds", () => {
  const end = at("2026-12-20T12:00:00Z");

  it("counts down one second per frame for 60 frames", () => {
    const frames = frameSeconds(end, end - 3_600_000);
    expect(frames).toHaveLength(60);
    expect(frames[0]).toBe(3600);
    expect(frames[59]).toBe(3541);
  });

  it("stops at 0 when less than 60 seconds are left", () => {
    const frames = frameSeconds(end, end - 10_000);
    expect(frames).toHaveLength(60);
    expect(frames.slice(0, 12)).toEqual([10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0, 0]);
    expect(frames[59]).toBe(0);
  });

  it("shows only 0 when the deadline is over", () => {
    expect(new Set(frameSeconds(end, end + 5000))).toEqual(new Set([0]));
  });
});

describe("zonedToIso", () => {
  it("uses the offset that applies on the date, not today", () => {
    expect(zonedToIso("2026-12-20", "12:00", "Europe/Berlin")?.iso).toBe("2026-12-20T12:00:00+01:00");
    expect(zonedToIso("2026-07-20", "12:00", "Europe/Berlin")?.iso).toBe("2026-07-20T12:00:00+02:00");
  });

  it("supports other zones, including partial hours and the date line", () => {
    expect(zonedToIso("2026-12-20", "12:00", "America/New_York")?.iso).toBe("2026-12-20T12:00:00-05:00");
    expect(zonedToIso("2026-12-20", "12:00", "Asia/Kolkata")?.iso).toBe("2026-12-20T12:00:00+05:30");
    expect(zonedToIso("2026-12-20", "12:00", "America/St_Johns")?.iso).toBe("2026-12-20T12:00:00-03:30");
    expect(zonedToIso("2026-12-20", "00:00", "Pacific/Kiritimati")?.iso).toBe("2026-12-20T00:00:00+14:00");
    expect(zonedToIso("2026-12-20", "12:00", "UTC")?.iso).toBe("2026-12-20T12:00:00+00:00");
  });

  it("is exact right before and after the clocks change", () => {
    const cases = [
      ["2026-03-29", "01:59", "+01:00"], ["2026-03-29", "03:00", "+02:00"],
      ["2026-10-25", "01:59", "+02:00"], ["2026-10-25", "03:00", "+01:00"],
    ] as const;
    for (const [date, time, offset] of cases) {
      expect(zonedToIso(date, time, "Europe/Berlin")).toMatchObject({
        iso: `${date}T${time}:00${offset}`, kind: "exact",
      });
    }
  });

  it("moves a skipped time forward", () => {
    expect(zonedToIso("2026-03-29", "02:30", "Europe/Berlin")).toMatchObject({
      iso: "2026-03-29T03:30:00+02:00", kind: "skipped",
    });
    expect(zonedToIso("2026-03-08", "02:30", "America/New_York")).toMatchObject({
      iso: "2026-03-08T03:30:00-04:00", kind: "skipped",
    });
  });

  it("uses the first occurrence of a repeated time", () => {
    expect(zonedToIso("2026-10-25", "02:30", "Europe/Berlin")).toMatchObject({
      iso: "2026-10-25T02:30:00+02:00", kind: "repeated",
    });
    expect(zonedToIso("2026-11-01", "01:30", "America/New_York")).toMatchObject({
      iso: "2026-11-01T01:30:00-04:00", kind: "repeated",
    });
  });

  it("counts the real elapsed time across a clock change", () => {
    const hoursBetween = (from: string, to: string) =>
      (zonedToIso(to, "12:00", "Europe/Berlin")!.epochMs -
        zonedToIso(from, "12:00", "Europe/Berlin")!.epochMs) / 3_600_000;
    expect(hoursBetween("2026-03-28", "2026-03-29")).toBe(23);
    expect(hoursBetween("2026-10-24", "2026-10-25")).toBe(25);
  });

  it("returns null for incomplete input", () => {
    expect(zonedToIso("", "12:00", "Europe/Berlin")).toBeNull();
    expect(zonedToIso("2026-12-20", "", "Europe/Berlin")).toBeNull();
  });
});
