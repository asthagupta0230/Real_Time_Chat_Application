import { StrictMode } from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../../../lib/api.js";
import useConversations from "./useConversations.js";

vi.mock("../../../lib/api.js", () => ({
  api: {
    messages: vi.fn(),
    user: vi.fn(),
  },
}));

const userId = "user-1";
const token = "token-1";
const addedAt = "2026-12-17T08:00:00.000Z";

function storedContact(id, name = id, overrides = {}) {
  return { id, name, nameSource: "local", addedAt, ...overrides };
}

function saveContacts(ownerId, contacts) {
  localStorage.setItem(`still.contacts.${ownerId}`, JSON.stringify(contacts));
}

function authFor(id = userId, sessionToken = token) {
  return { user: { id }, token: sessionToken, authStatus: "signed-in" };
}

function mountConversations(contacts = [], ownerId = userId, sessionToken = token) {
  saveContacts(ownerId, contacts);
  return renderHook(({ auth }) => useConversations(auth), {
    initialProps: { auth: authFor(ownerId, sessionToken) },
  });
}

async function waitForLoaded(result, ownerId = userId) {
  await waitFor(() => {
    expect(result.current.loadedUserId).toBe(ownerId);
    expect(result.current.isLoadingContacts).toBe(false);
  });
}

beforeEach(() => {
  localStorage.clear();
  vi.resetAllMocks();
  api.messages.mockResolvedValue({ messages: [], hasMore: false });
  api.user.mockImplementation(async (_token, id) => ({
    user: { id, username: `User ${id}`, is_online: false, last_seen: null },
  }));
});

describe("useConversations", () => {
  it("starts with empty conversation state when signed out", () => {
    const { result } = renderHook(() => useConversations({ user: null, token: null, authStatus: "signed-out" }));

    expect(result.current.conversations).toEqual([]);
    expect(result.current.activeConversation).toBeNull();
    expect(result.current.activeId).toBe("");
    expect(result.current.onlineUsers.size).toBe(0);
    expect(result.current.query).toBe("");
    expect(result.current.filter).toBe("all");
  });

  it("loads stored contacts, message history, server names, and unread counts", async () => {
    const contact = storedContact("peer-a", "Account peer-a", { nameSource: "auto" });
    const historyMessage = {
      id: "message-a",
      sender_id: "peer-a",
      receiver_id: userId,
      content: "Hello",
      created_at: "2026-12-17T09:00:00.000Z",
      is_delivered: false,
      is_read: false,
    };
    saveContacts(userId, [contact]);
    api.messages.mockResolvedValue({ messages: [historyMessage], hasMore: true });
    api.user.mockResolvedValue({
      user: { id: "peer-a", username: "Alex Peer", is_online: true, last_seen: null },
    });

    const { result } = renderHook(() => useConversations(authFor()));

    expect(result.current.isLoadingContacts).toBe(true);
    await waitForLoaded(result);

    expect(api.messages).toHaveBeenCalledWith(token, "peer-a");
    expect(api.user).toHaveBeenCalledWith(token, "peer-a");
    expect(result.current.activeId).toBe("");
    expect(result.current.conversations[0]).toMatchObject({
      name: "Alex Peer",
      nameSource: "server",
      unreadCount: 1,
      messages: [{ id: "message-a", from: "them", text: "Hello" }],
      preview: "Hello",
    });
    expect(result.current.historyHasMore["peer-a"]).toBe(true);
  });

  it("avoids duplicate history requests during StrictMode replays and auth status changes", async () => {
    saveContacts(userId, [storedContact("peer-a")]);
    api.messages.mockResolvedValue({ messages: [], hasMore: false });
    const wrapper = ({ children }) => <StrictMode>{children}</StrictMode>;
    const { result, rerender } = renderHook(({ auth }) => useConversations(auth), {
      initialProps: { auth: authFor() },
      wrapper,
    });

    rerender({ auth: { ...authFor(), authStatus: "checking" } });
    rerender({ auth: authFor() });
    await waitForLoaded(result);

    expect(api.messages).toHaveBeenCalledTimes(1);
    expect(api.user).toHaveBeenCalledTimes(1);
  });

  it("records history errors while retaining the contact", async () => {
    saveContacts(userId, [storedContact("peer-a", "Peer A")]);
    api.messages.mockRejectedValue(new Error("History unavailable"));

    const { result } = renderHook(() => useConversations(authFor()));
    await waitForLoaded(result);

    expect(result.current.conversations).toHaveLength(1);
    expect(result.current.historyErrors["peer-a"]).toBe("History unavailable");
    expect(result.current.conversations[0].messages).toEqual([]);
  });

  it("orders pinned contacts first, then by most recent activity", async () => {
    saveContacts(userId, [
      storedContact("peer-old", "Old", { addedAt: "2026-12-15T08:00:00.000Z" }),
      storedContact("peer-new", "New", { addedAt: "2026-12-16T08:00:00.000Z" }),
      storedContact("peer-pinned", "Pinned", { addedAt: "2026-12-14T08:00:00.000Z", pinned: true }),
    ]);
    const { result } = renderHook(() => useConversations(authFor()));
    await waitForLoaded(result);

    expect(result.current.visibleConversations.map((item) => item.id)).toEqual([
      "peer-pinned",
      "peer-new",
      "peer-old",
    ]);
  });

  it("selects a conversation without clearing unread state before it is read", async () => {
    saveContacts(userId, [storedContact("peer-a", "Peer A"), storedContact("peer-b", "Peer B")]);
    api.messages.mockImplementation(async (_token, id) => ({
      messages: id === "peer-a" ? [{
        id: "unread",
        sender_id: id,
        receiver_id: userId,
        content: "Unread",
        created_at: "2026-12-17T09:00:00.000Z",
        is_read: false,
      }] : [],
      hasMore: false,
    }));

    const { result } = renderHook(() => useConversations(authFor()));
    await waitForLoaded(result);
    let hadUnread;

    act(() => { hadUnread = result.current.selectConversation("peer-a"); });

    expect(hadUnread).toBe(true);
    expect(result.current.activeId).toBe("peer-a");
    expect(result.current.conversations.find((item) => item.id === "peer-a").unreadCount).toBe(1);
  });

  it("keeps the inbox open for one restored contact until the user selects it", async () => {
    saveContacts(userId, [storedContact("only-peer")]);
    const { result } = renderHook(() => useConversations(authFor()));

    await waitForLoaded(result);

    expect(result.current.conversations).toHaveLength(1);
    expect(result.current.activeId).toBe("");
    expect(result.current.activeConversation).toBeNull();

    act(() => result.current.selectConversation("only-peer"));
    expect(result.current.activeId).toBe("only-peer");
  });

  it("does not automatically select one of several restored contacts", async () => {
    saveContacts(userId, [storedContact("peer-a"), storedContact("peer-b")]);
    const { result } = renderHook(() => useConversations(authFor()));

    await waitForLoaded(result);

    expect(result.current.activeId).toBe("");
    expect(result.current.activeConversation).toBeNull();
    expect(result.current.conversations).toHaveLength(2);
  });

  it("keeps a single-contact inbox open when conversation data changes", async () => {
    saveContacts(userId, [storedContact("only-peer")]);
    const { result } = renderHook(() => useConversations(authFor()));
    await waitForLoaded(result);

    act(() => {
      result.current.updateConversations(userId, (items) => items.map((item) => ({
        ...item,
        preview: "Incoming message",
        unreadCount: 1,
      })));
    });

    expect(result.current.activeId).toBe("");
    expect(result.current.activeConversation).toBeNull();
    expect(result.current.conversations[0]).toMatchObject({ preview: "Incoming message", unreadCount: 1 });
  });

  it("does not switch from the selected contact when an inactive contact updates", async () => {
    saveContacts(userId, [storedContact("peer-a"), storedContact("peer-b")]);
    const { result } = renderHook(() => useConversations(authFor()));
    await waitForLoaded(result);
    act(() => result.current.selectConversation("peer-a"));

    act(() => {
      result.current.updateConversations(userId, (items) => items.map((item) => item.id === "peer-b"
        ? { ...item, preview: "New message", unreadCount: 1 }
        : item));
    });

    expect(result.current.activeId).toBe("peer-a");
    expect(result.current.activeConversation.id).toBe("peer-a");
    expect(result.current.conversations.find((item) => item.id === "peer-b")).toMatchObject({
      preview: "New message",
      unreadCount: 1,
    });
  });

  it("searches contacts by name, ID, and preview", async () => {
    saveContacts(userId, [storedContact("peer-a", "Alice"), storedContact("peer-b", "Bob")]);
    const { result } = renderHook(() => useConversations(authFor()));
    await waitForLoaded(result);

    act(() => result.current.setQuery("bob"));
    expect(result.current.visibleConversations.map((item) => item.id)).toEqual(["peer-b"]);
    act(() => result.current.setQuery("peer-a"));
    expect(result.current.visibleConversations.map((item) => item.id)).toEqual(["peer-a"]);
  });

  it("filters to online contacts and reports the online count", async () => {
    saveContacts(userId, [storedContact("peer-a"), storedContact("peer-b")]);
    const { result } = renderHook(() => useConversations(authFor()));
    await waitForLoaded(result);

    act(() => {
      result.current.updateOnlineUsers(userId, new Set(["peer-b"]));
      result.current.setFilter("online");
    });

    expect(result.current.onlineCount).toBe(1);
    expect(result.current.visibleConversations.map((item) => item.id)).toEqual(["peer-b"]);
  });

  it("renames the active contact and persists the local name", async () => {
    saveContacts(userId, [storedContact("peer-a", "Peer A")]);
    const { result } = renderHook(() => useConversations(authFor()));
    await waitForLoaded(result);
    act(() => result.current.setContactName(" New Name "));
    act(() => result.current.selectConversation("peer-a"));

    let renamed;
    act(() => { renamed = result.current.renameActiveContact(); });
    await waitFor(() => expect(result.current.conversations[0].name).toBe("New Name"));

    expect(renamed).toBe(true);
    expect(result.current.conversations[0].nameSource).toBe("local");
    expect(JSON.parse(localStorage.getItem(`still.contacts.${userId}`))[0].name).toBe("New Name");
  });

  it("removes the active contact and selects the next conversation", async () => {
    saveContacts(userId, [storedContact("peer-a"), storedContact("peer-b")]);
    const { result } = renderHook(() => useConversations(authFor()));
    await waitForLoaded(result);
    act(() => result.current.selectConversation("peer-a"));

    let removed;
    act(() => { removed = result.current.removeActiveConversation(); });

    expect(removed).toBe(true);
    expect(result.current.conversations.map((item) => item.id)).toEqual(["peer-b"]);
    expect(result.current.activeId).toBe("peer-b");
    expect(result.current.historyErrors["peer-a"]).toBeUndefined();
  });

  it("toggles the pinned state", async () => {
    saveContacts(userId, [storedContact("peer-a", "Peer A", { pinned: false })]);
    const { result } = renderHook(() => useConversations(authFor()));
    await waitForLoaded(result);

    let pinned;
    act(() => { pinned = result.current.togglePinned("peer-a"); });
    expect(pinned).toBe(true);
    expect(result.current.conversations[0].pinned).toBe(true);

    act(() => { pinned = result.current.togglePinned("peer-a"); });
    expect(pinned).toBe(false);
    expect(result.current.conversations[0].pinned).toBe(false);
  });

  it("accepts unread updates only from the current authenticated user", async () => {
    saveContacts(userId, [storedContact("peer-a")]);
    const { result } = renderHook(() => useConversations(authFor()));
    await waitForLoaded(result);

    act(() => {
      result.current.updateConversations("other-user", (items) => items.map((item) => ({ ...item, unreadCount: 99 })));
    });
    expect(result.current.conversations[0].unreadCount).toBe(0);

    act(() => {
      result.current.updateConversations(userId, (items) => items.map((item) => ({ ...item, unreadCount: 2 })));
    });
    expect(result.current.conversations[0].unreadCount).toBe(2);
  });

  it("adds a contact and loads its initial message history", async () => {
    const peerId = "22222222-2222-4222-8222-222222222222";
    api.user.mockResolvedValue({ user: { id: peerId, username: "New Peer" } });
    const { result } = renderHook(() => useConversations(authFor()));
    await waitForLoaded(result);
    act(() => {
      result.current.setContactId(peerId);
      result.current.setContactNote("Friend");
    });
    const onContactAdded = vi.fn();

    await act(async () => { await result.current.addContact(onContactAdded); });

    expect(onContactAdded).toHaveBeenCalledOnce();
    expect(result.current.activeId).toBe(peerId);
    expect(result.current.conversations[0]).toMatchObject({ name: "New Peer", role: "Friend" });
    expect(result.current.contactId).toBe("");
    expect(result.current.contactNote).toBe("");
    expect(api.messages).toHaveBeenCalledWith(token, peerId);
  });

  it("loads older history with the existing cursor and merges it chronologically", async () => {
    const newest = {
      id: "newest",
      sender_id: userId,
      receiver_id: "peer-a",
      content: "Newest",
      created_at: "2026-12-17T10:00:00.000Z",
    };
    const older = {
      id: "older",
      sender_id: "peer-a",
      receiver_id: userId,
      content: "Older",
      created_at: "2026-12-17T09:00:00.000Z",
    };
    saveContacts(userId, [storedContact("peer-a")]);
    api.messages
      .mockResolvedValueOnce({ messages: [newest], hasMore: true })
      .mockResolvedValueOnce({ messages: [older], hasMore: false });
    const { result } = renderHook(() => useConversations(authFor()));
    await waitForLoaded(result);
    act(() => result.current.selectConversation("peer-a"));
    const onBeforeLoad = vi.fn();

    await act(async () => { await result.current.loadOlderHistory(onBeforeLoad); });

    expect(onBeforeLoad).toHaveBeenCalledOnce();
    expect(api.messages).toHaveBeenLastCalledWith(token, "peer-a", {
      limit: 50,
      before: newest.created_at,
      beforeId: newest.id,
    });
    expect(result.current.conversations[0].messages.map((message) => message.id)).toEqual(["older", "newest"]);
    expect(result.current.historyHasMore["peer-a"]).toBe(false);
  });

  it("clears in-memory user conversation state on logout but preserves that user's stored contacts", async () => {
    saveContacts(userId, [storedContact("peer-a")]);
    const { result, rerender } = renderHook(({ auth }) => useConversations(auth), {
      initialProps: { auth: authFor() },
    });
    await waitForLoaded(result);

    rerender({ auth: { user: null, token: null, authStatus: "signed-out" } });

    expect(result.current.conversations).toEqual([]);
    expect(result.current.activeId).toBe("");
    await waitFor(() => expect(result.current.loadedUserId).toBeNull());
    expect(result.current.onlineUsers.size).toBe(0);
    expect(localStorage.getItem(`still.contacts.${userId}`)).not.toBeNull();
  });

  it("shows only the next user's data immediately and ignores late history from the previous user", async () => {
    const userTwo = "user-2";
    saveContacts(userId, [storedContact("old-peer")]);
    saveContacts(userTwo, [storedContact("new-peer")]);
    let resolveOldHistory;
    api.messages.mockImplementation((_token, id) => id === "old-peer"
      ? new Promise((resolve) => { resolveOldHistory = resolve; })
      : Promise.resolve({ messages: [], hasMore: false }));
    const { result, rerender } = renderHook(({ auth }) => useConversations(auth), {
      initialProps: { auth: authFor() },
    });
    await waitFor(() => expect(api.messages).toHaveBeenCalledWith(token, "old-peer"));

    rerender({ auth: authFor(userTwo, "token-2") });
    expect(result.current.conversations.map((item) => item.id)).toEqual(["new-peer"]);
    await waitForLoaded(result, userTwo);
    await act(async () => {
      resolveOldHistory({ messages: [{
        id: "old-message",
        sender_id: "old-peer",
        receiver_id: userId,
        content: "Private to user one",
        created_at: "2026-12-17T09:00:00.000Z",
      }], hasMore: false });
    });

    expect(result.current.conversations.map((item) => item.id)).toEqual(["new-peer"]);
    expect(result.current.conversations[0].messages).toEqual([]);
    expect(JSON.parse(localStorage.getItem(`still.contacts.${userTwo}`))).toMatchObject([{ id: "new-peer" }]);
  });
});
