import { describe, expect, it } from "vitest";
import { mergeMessages, sortMessages } from "./messageUtils.js";

describe("message utilities", () => {
  it("returns an empty list for empty inputs", () => {
    expect(sortMessages([])).toEqual([]);
    expect(mergeMessages([], [])).toEqual([]);
  });

  it("preserves input order when timestamps are missing or invalid", () => {
    const withoutTimestamp = { id: "missing" };
    const invalidTimestamp = { id: "invalid", createdAt: "not-a-date" };

    expect(sortMessages([withoutTimestamp, invalidTimestamp])).toEqual([
      withoutTimestamp,
      invalidTimestamp,
    ]);
  });

  it("deduplicates by ID, keeps the last version, and sorts chronologically", () => {
    const duplicateOld = { id: "same", createdAt: "2026-12-17T10:00:00.000Z", text: "old" };
    const tieFirst = { id: "tie-1", createdAt: "2026-12-17T11:00:00.000Z" };
    const tieSecond = { id: "tie-2", createdAt: "2026-12-17T11:00:00.000Z" };
    const duplicateLatest = { id: "same", createdAt: "2026-12-17T09:00:00.000Z", text: "latest" };

    expect(sortMessages([duplicateOld, tieFirst, tieSecond, duplicateLatest])).toEqual([
      duplicateLatest,
      tieFirst,
      tieSecond,
    ]);
  });

  it("merges history and live lists without duplicate message IDs", () => {
    const historyMessage = { id: "one", createdAt: "2026-12-17T09:00:00.000Z" };
    const liveMessage = { id: "two", createdAt: "2026-12-17T10:00:00.000Z" };
    const updatedHistoryMessage = { ...historyMessage, text: "updated" };

    expect(mergeMessages([liveMessage], [historyMessage], [updatedHistoryMessage])).toEqual([
      updatedHistoryMessage,
      liveMessage,
    ]);
  });
});
