import { describe, expect, it } from "vitest";
import {
  formatLastSeen,
  formatMessageTime,
  getDateSeparatorLabel,
  isSameCalendarDay,
} from "./dateUtils.js";

describe("date utilities", () => {
  it("uses the existing localized message and last-seen formats", () => {
    const date = new Date("2026-12-17T04:30:00.000Z");

    expect(formatMessageTime(date)).toBe(date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }));
    expect(formatLastSeen(date)).toBe(date.toLocaleString());
  });

  it("labels the current day, the previous day, and older dates", () => {
    const today = new Date(2026, 11, 17, 12);
    const yesterday = new Date(2026, 11, 16, 12);
    const older = new Date(2026, 10, 30, 12);

    expect(getDateSeparatorLabel(today, today)).toBe("Today");
    expect(getDateSeparatorLabel(yesterday, today)).toBe("Yesterday");
    expect(getDateSeparatorLabel(older, today)).toBe(older.toLocaleDateString([], {
      weekday: "short",
      month: "short",
      day: "numeric",
      year: older.getFullYear() === today.getFullYear() ? undefined : "numeric",
    }));
  });

  it("compares calendar dates using the local date representation", () => {
    expect(isSameCalendarDay("2026-12-17T01:00:00", "2026-12-17T23:00:00")).toBe(true);
    expect(isSameCalendarDay("2026-12-17T23:00:00", "2026-12-18T01:00:00")).toBe(false);
  });
});
