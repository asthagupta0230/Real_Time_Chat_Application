import { describe, expect, it } from "vitest";
import {
  applySenderName,
  getContactColor,
  getConversationPreview,
  isValidContactId,
  makeInitials,
  normalizeContact,
  withMessages,
} from "./conversationUtils.js";

describe("conversation utilities", () => {
  it("generates initials and preserves normalized contact naming behavior", () => {
    expect(makeInitials("  alex river stone ")).toBe("AR");
    expect(makeInitials("")).toBe("?");
    expect(getContactColor(2)).toBe("avatar-lilac");
    expect(isValidContactId("abcdef12-3456-7890-abcd-ef1234567890")).toBe(true);
    expect(isValidContactId("not-a-uuid")).toBe(false);
    expect(normalizeContact({
      id: "ABCDEF12-3456-7890-ABCD-EF1234567890",
      addedAt: "2026-12-17T09:00:00.000Z",
    }, 2)).toMatchObject({
      id: "abcdef12-3456-7890-abcd-ef1234567890",
      name: "Account abcdef12",
      nameSource: "auto",
      initials: "AA",
      color: "avatar-lilac",
      role: "Contact",
      pinned: false,
      unreadCount: 0,
      lastSeen: null,
      preview: "No messages yet",
      time: "New",
    });
  });

  it("preserves a user-provided contact name and applies a server name only to auto-named contacts", () => {
    const localContact = normalizeContact({
      id: "peer-id",
      name: "My colleague",
      nameSource: "local",
      addedAt: "2026-12-17T09:00:00.000Z",
    });
    expect(applySenderName(localContact, [{ from: "them", senderName: "Server name" }])).toBe(localContact);

    const incomingContact = {
      ...localContact,
      name: "Account peer-id",
      nameSource: "auto",
      role: "Added from an incoming message",
    };
    expect(applySenderName(incomingContact, [{ from: "them", senderName: "Server name" }])).toMatchObject({
      name: "Server name",
      initials: "SN",
      nameSource: "server",
      role: "Contact",
    });
  });

  it("formats previews and updates message-derived conversation fields", () => {
    const contact = { id: "peer", addedAt: "2026-12-17T08:00:00.000Z" };
    const earlier = { id: "one", createdAt: "2026-12-17T09:00:00.000Z", from: "them", text: "Earlier", time: "09:00" };
    const latest = { id: "two", createdAt: "2026-12-17T10:00:00.000Z", from: "me", text: "Latest", time: "10:00" };

    expect(getConversationPreview([])).toBe("No messages yet");
    expect(getConversationPreview([earlier])).toBe("Earlier");
    expect(getConversationPreview([latest])).toBe("You: Latest");
    expect(withMessages(contact, [latest], [earlier])).toMatchObject({
      messages: [earlier, latest],
      preview: "You: Latest",
      lastActivity: latest.createdAt,
      time: latest.time,
    });
    expect(withMessages(contact, [])).toMatchObject({
      messages: [],
      preview: "No messages yet",
      lastActivity: contact.addedAt,
      time: "New",
    });
  });
});
