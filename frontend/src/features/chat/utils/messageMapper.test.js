import { describe, expect, it, vi } from "vitest";
import { toUiMessage } from "./messageMapper.js";

describe("toUiMessage", () => {
  it("maps a message sent by the current user to the existing UI shape", () => {
    const message = toUiMessage({
      id: "message-1",
      sender_id: 7,
      receiver_id: 9,
      content: "Hello",
      created_at: "2026-12-17T04:30:00.000Z",
      sender_username: "Alex",
      is_delivered: true,
      is_read: false,
      delivered_at: "2026-12-17T04:31:00.000Z",
    }, "7");

    expect(message).toMatchObject({
      id: "message-1",
      from: "me",
      text: "Hello",
      senderName: "Alex",
      createdAt: "2026-12-17T04:30:00.000Z",
      delivered: true,
      read: false,
      deliveredAt: "2026-12-17T04:31:00.000Z",
      readAt: null,
    });
    expect(message.time).toMatch(/^\d{1,2}:\d{2}\s?(AM|PM)?$/i);
  });

  it("maps another user's message and falls back to the nested sender name", () => {
    const message = toUiMessage({
      sender_id: 9,
      receiver_id: 7,
      content: "Hi",
      created_at: "2026-12-17T04:30:00.000Z",
      sender: { username: "Sam" },
      is_delivered: false,
      is_read: true,
      read_at: "2026-12-17T04:32:00.000Z",
    }, 7);

    expect(message).toMatchObject({
      from: "them",
      text: "Hi",
      senderName: "Sam",
      delivered: false,
      read: true,
      deliveredAt: null,
      readAt: "2026-12-17T04:32:00.000Z",
    });
  });

  it("uses the current time and fallback ID when optional message fields are missing", () => {
    const now = new Date("2026-12-17T04:30:00.000Z");
    vi.useFakeTimers();
    vi.setSystemTime(now);

    try {
      expect(toUiMessage({ sender_id: 9, receiver_id: 7 }, 7)).toMatchObject({
        id: `9-7-${now.getTime()}`,
        from: "them",
        text: undefined,
        senderName: "",
        createdAt: now.toISOString(),
        delivered: false,
        read: false,
        deliveredAt: null,
        readAt: null,
      });
    } finally {
      vi.useRealTimers();
    }
  });
});
