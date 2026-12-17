import { StrictMode } from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import useChatSocket from "./useChatSocket.js";

const { mockSocketService } = vi.hoisted(() => ({
  mockSocketService: {
    connect: vi.fn(),
    release: vi.fn(),
    subscribeToConnectionStatus: vi.fn(),
  },
}));

vi.mock("../services/socketService.js", () => ({ socketService: mockSocketService }));

const USER_ID = "11111111-1111-4111-8111-111111111111";
const PEER_ID = "22222222-2222-4222-8222-222222222222";
const MESSAGE_ID = "33333333-3333-4333-8333-333333333333";
const USER = { id: USER_ID, username: "Current User" };

function createSocket() {
  const handlers = new Map();
  const socket = {
    connected: true,
    handlers,
    on: vi.fn((event, listener) => {
      if (!handlers.has(event)) handlers.set(event, new Set());
      handlers.get(event).add(listener);
    }),
    off: vi.fn((event, listener) => handlers.get(event)?.delete(listener)),
    emit: vi.fn(),
    timeout: vi.fn(() => socket),
    fire(event, payload) {
      handlers.get(event)?.forEach((listener) => listener(payload));
    },
  };
  return socket;
}

function makeContact(id = PEER_ID, messages = []) {
  return {
    id,
    name: "Peer",
    nameSource: "server",
    role: "Contact",
    addedAt: "2026-01-01T00:00:00.000Z",
    messages,
    unreadCount: 0,
    preview: "No messages yet",
    time: "New",
  };
}

function makeMessage(overrides = {}) {
  return {
    id: MESSAGE_ID,
    sender_id: PEER_ID,
    receiver_id: USER_ID,
    sender_username: "Peer Name",
    content: "Hello",
    created_at: "2026-01-01T00:00:00.000Z",
    is_delivered: false,
    is_read: false,
    ...overrides,
  };
}

describe("useChatSocket", () => {
  let socket;
  let replacementSocket;
  let state;
  let updateConversations;
  let updateOnlineUsers;
  let statusListeners;
  let props;

  beforeEach(() => {
    vi.clearAllMocks();
    socket = createSocket();
    replacementSocket = createSocket();
    state = { conversations: [], onlineUsers: new Set() };
    updateConversations = vi.fn((ownerId, updater) => {
      if (ownerId !== USER_ID) return;
      state.conversations = typeof updater === "function" ? updater(state.conversations) : updater;
    });
    updateOnlineUsers = vi.fn((ownerId, updater) => {
      if (ownerId !== USER_ID) return;
      state.onlineUsers = typeof updater === "function" ? updater(state.onlineUsers) : updater;
    });
    statusListeners = new Set();
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
    document.hasFocus = vi.fn(() => true);
    mockSocketService.connect.mockImplementation(({ userId, token }) => userId === USER_ID && token === "token-a" ? socket : replacementSocket);
    mockSocketService.subscribeToConnectionStatus.mockImplementation((listener) => {
      statusListeners.add(listener);
      listener("connecting");
      return () => statusListeners.delete(listener);
    });
    props = {
      user: USER,
      token: "token-a",
      authStatus: "signed-in",
      activeId: "",
      activeConversation: null,
      conversations: state.conversations,
      isConversationVisible: false,
      updateConversations,
      updateOnlineUsers,
      onSessionExpired: vi.fn(),
    };
  });

  it("initializes the authenticated session and disconnects on logout cleanup", async () => {
    const { rerender, unmount } = renderHook((hookProps) => useChatSocket(hookProps), { initialProps: props });
    expect(mockSocketService.connect).toHaveBeenCalledWith({ userId: USER_ID, token: "token-a" });
    expect(socket.handlers.get("receive_message").size).toBe(1);

    rerender({ ...props, authStatus: "signed-out" });
    expect(socket.handlers.get("receive_message").size).toBe(0);
    expect(mockSocketService.release).toHaveBeenCalledWith(`${USER_ID}:token-a`);

    unmount();
  });

  it("subscribes once per event in StrictMode and removes listeners on unmount", () => {
    const wrapper = ({ children }) => <StrictMode>{children}</StrictMode>;
    const { unmount } = renderHook(() => useChatSocket(props), { wrapper });

    for (const event of ["connect", "receive_message", "typing", "user_online", "message_status", "messages_read"]) {
      expect(socket.handlers.get(event)?.size).toBe(1);
    }
    unmount();
    for (const listeners of socket.handlers.values()) expect(listeners.size).toBe(0);
  });

  it("loads presence on connect and applies online and offline updates", () => {
    const { result } = renderHook(() => useChatSocket(props));
    const onlineResponse = { success: true, onlineUsers: [PEER_ID] };
    socket.emit.mockImplementation((event, ...args) => {
      if (event === "get_online_users") args[0](onlineResponse);
    });

    act(() => {
      statusListeners.forEach((listener) => listener("connected"));
      socket.fire("connect");
      socket.fire("user_online", { userId: PEER_ID });
    });
    expect(result.current.socketStatus).toBe("connected");
    expect(state.onlineUsers.has(PEER_ID)).toBe(true);

    act(() => socket.fire("user_offline", { userId: PEER_ID, lastSeen: "2026-02-01T00:00:00.000Z" }));
    expect(state.onlineUsers.has(PEER_ID)).toBe(false);
    expect(state.conversations).toEqual([]);
  });

  it("keeps an online receiver's message unread until the conversation is opened", () => {
    const { result } = renderHook(() => useChatSocket(props));

    act(() => {
      socket.fire("user_online", { userId: PEER_ID });
      socket.fire("receive_message", makeMessage());
      socket.fire("typing", { userId: PEER_ID });
    });

    expect(socket.emit).toHaveBeenCalledWith("message_delivered_ack", { messageId: MESSAGE_ID });
    expect(state.conversations[0].id).toBe(PEER_ID);
    expect(state.conversations[0].name).toBe("Peer Name");
    expect(state.conversations[0].messages[0].text).toBe("Hello");
    expect(state.conversations[0].unreadCount).toBe(1);
    expect(state.onlineUsers.has(PEER_ID)).toBe(true);
    expect(socket.emit).not.toHaveBeenCalledWith("mark_messages_read", expect.anything(), expect.anything());
    expect(result.current.typingUserId).toBe(PEER_ID);

    act(() => socket.fire("receive_message", makeMessage()));
    expect(state.conversations[0].unreadCount).toBe(1);
    expect(result.current.typingUserId).toBe(PEER_ID);

    act(() => socket.fire("stop_typing", { userId: PEER_ID }));
    expect(result.current.typingUserId).toBe("");
  });

  it("does not mark a message read while another conversation is active", () => {
    props.activeId = "another-peer";
    props.activeConversation = makeContact("another-peer");
    props.conversations = [makeContact("another-peer")];
    props.isConversationVisible = true;
    const { result } = renderHook(() => useChatSocket(props));

    act(() => socket.fire("receive_message", makeMessage()));

    act(() => result.current.reportRenderedMessages("another-peer", []));
    expect(socket.emit).not.toHaveBeenCalledWith("mark_messages_read", expect.anything(), expect.anything());
    expect(state.conversations.find((item) => item.id === PEER_ID).unreadCount).toBe(1);
    expect(result.current.socketStatus).toBe("connecting");
  });

  it("marks only rendered incoming messages read when the active conversation is visible and focused", () => {
    props.activeId = PEER_ID;
    props.activeConversation = makeContact();
    props.conversations = [makeContact()];
    props.isConversationVisible = true;
    socket.emit.mockImplementation((event, payload, callback) => {
      if (event === "mark_messages_read") callback({ success: true, updated: payload.messageIds.length });
    });
    const { result, rerender } = renderHook((hookProps) => useChatSocket(hookProps), { initialProps: props });

    act(() => socket.fire("receive_message", makeMessage()));
    rerender({ ...props, conversations: state.conversations, activeConversation: state.conversations[0] });
    act(() => result.current.reportRenderedMessages(PEER_ID, []));
    expect(socket.emit).not.toHaveBeenCalledWith("mark_messages_read", expect.anything(), expect.anything());
    expect(state.conversations[0].messages[0].read).toBe(false);

    act(() => result.current.reportRenderedMessages(PEER_ID, [MESSAGE_ID]));

    expect(socket.emit).toHaveBeenCalledWith("mark_messages_read", {
      senderId: PEER_ID,
      messageIds: [MESSAGE_ID],
    }, expect.any(Function));
    expect(state.conversations[0].messages[0]).toMatchObject({ read: true, delivered: true });
    expect(state.conversations[0].unreadCount).toBe(0);
    act(() => result.current.reportRenderedMessages(PEER_ID, [MESSAGE_ID]));
    expect(socket.emit.mock.calls.filter(([event]) => event === "mark_messages_read")).toHaveLength(1);
  });

  it("does not mark rendered messages read while the browser tab is hidden", () => {
    props.activeId = PEER_ID;
    props.activeConversation = makeContact();
    props.conversations = [makeContact()];
    props.isConversationVisible = true;
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
    const { result, rerender } = renderHook((hookProps) => useChatSocket(hookProps), { initialProps: props });

    act(() => socket.fire("receive_message", makeMessage()));
    rerender({ ...props, conversations: state.conversations, activeConversation: state.conversations[0] });
    act(() => result.current.reportRenderedMessages(PEER_ID, [MESSAGE_ID]));

    expect(socket.emit).not.toHaveBeenCalledWith("mark_messages_read", expect.anything(), expect.anything());
    expect(state.conversations[0].messages[0].read).toBe(false);
    expect(state.conversations[0].unreadCount).toBe(1);
  });

  it("marks a visible active conversation read even when its window is not focused", () => {
    props.activeId = PEER_ID;
    props.activeConversation = makeContact();
    props.conversations = [makeContact()];
    props.isConversationVisible = true;
    document.hasFocus.mockReturnValue(false);
    socket.emit.mockImplementation((event, payload, callback) => {
      if (event === "mark_messages_read") callback({ success: true, updated: payload.messageIds.length });
    });
    const { result, rerender } = renderHook((hookProps) => useChatSocket(hookProps), { initialProps: props });

    act(() => socket.fire("receive_message", makeMessage()));
    rerender({ ...props, conversations: state.conversations, activeConversation: state.conversations[0] });
    act(() => result.current.reportRenderedMessages(PEER_ID, [MESSAGE_ID]));

    expect(socket.emit).toHaveBeenCalledWith("mark_messages_read", {
      senderId: PEER_ID,
      messageIds: [MESSAGE_ID],
    }, expect.any(Function));
    expect(state.conversations[0].messages[0]).toMatchObject({ read: true, delivered: true });
  });

  it("does not mark messages read when the active conversation is not actually open", () => {
    props.activeId = PEER_ID;
    props.activeConversation = makeContact();
    props.conversations = [makeContact()];
    props.isConversationVisible = false;
    const { result, rerender } = renderHook((hookProps) => useChatSocket(hookProps), { initialProps: props });

    act(() => socket.fire("receive_message", makeMessage()));
    rerender({ ...props, conversations: state.conversations, activeConversation: state.conversations[0] });
    act(() => result.current.reportRenderedMessages(PEER_ID, [MESSAGE_ID]));

    expect(socket.emit).not.toHaveBeenCalledWith("mark_messages_read", expect.anything(), expect.anything());
    expect(state.conversations[0].unreadCount).toBe(1);
  });

  it("defers read acknowledgement until the tab becomes visible", () => {
    props.activeId = PEER_ID;
    props.activeConversation = makeContact();
    props.conversations = [makeContact()];
    props.isConversationVisible = true;
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
    socket.emit.mockImplementation((event, payload, callback) => {
      if (event === "mark_messages_read") callback({ success: true, updated: payload.messageIds.length });
    });
    const { result, rerender } = renderHook((hookProps) => useChatSocket(hookProps), { initialProps: props });

    act(() => socket.fire("receive_message", makeMessage()));
    rerender({ ...props, conversations: state.conversations, activeConversation: state.conversations[0] });
    act(() => result.current.reportRenderedMessages(PEER_ID, [MESSAGE_ID]));
    expect(socket.emit).not.toHaveBeenCalledWith("mark_messages_read", expect.anything(), expect.anything());

    Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
    act(() => document.dispatchEvent(new Event("visibilitychange")));
    expect(socket.emit).toHaveBeenCalledWith("mark_messages_read", {
      senderId: PEER_ID,
      messageIds: [MESSAGE_ID],
    }, expect.any(Function));
  });

  it("updates delivery and read receipts on existing messages", () => {
    state.conversations = [makeContact(PEER_ID, [{ id: MESSAGE_ID, from: "me", text: "Hello", createdAt: "2026-01-01T00:00:00.000Z" }])];
    props.conversations = state.conversations;
    const { rerender } = renderHook((hookProps) => useChatSocket(hookProps), { initialProps: props });

    act(() => socket.fire("message_status", { messageId: MESSAGE_ID, status: "delivered", deliveredAt: "2026-01-01T00:00:01.000Z" }));
    expect(state.conversations[0].messages[0]).toMatchObject({ delivered: true, deliveredAt: "2026-01-01T00:00:01.000Z" });

    act(() => socket.fire("messages_read", { messageIds: [MESSAGE_ID], readAt: "2026-01-01T00:00:02.000Z" }));
    expect(state.conversations[0].messages[0]).toMatchObject({ delivered: true, read: true, readAt: "2026-01-01T00:00:02.000Z" });
    rerender({ ...props, conversations: state.conversations });
  });

  it("sends the existing typing payload and handles typing timeout cancellation", () => {
    vi.useFakeTimers();
    const { result, unmount } = renderHook(() => useChatSocket(props));

    act(() => result.current.updateTyping(PEER_ID, "hello"));
    expect(socket.emit).toHaveBeenCalledWith("typing", { receiverId: PEER_ID });
    act(() => vi.advanceTimersByTime(1400));
    expect(socket.emit).toHaveBeenCalledWith("stop_typing", { receiverId: PEER_ID });

    unmount();
    vi.useRealTimers();
  });

  it("preserves a read receipt that arrives before the send acknowledgement", async () => {
    state.conversations = [makeContact()];
    props.conversations = state.conversations;
    let sendAcknowledgement;
    socket.emit.mockImplementation((event, _payload, callback) => {
      if (event === "send_message") sendAcknowledgement = callback;
    });
    const { result } = renderHook(() => useChatSocket(props));

    let sendPromise;
    act(() => {
      sendPromise = result.current.sendMessage(PEER_ID, "Hello");
      socket.fire("messages_read", { messageIds: [MESSAGE_ID], readAt: "2026-01-01T00:00:02.000Z" });
    });
    await act(async () => {
      sendAcknowledgement(null, {
        success: true,
        message: makeMessage({
          id: MESSAGE_ID,
          sender_id: USER_ID,
          receiver_id: PEER_ID,
          is_delivered: true,
          is_read: false,
        }),
      });
      await sendPromise;
    });

    expect(state.conversations[0].messages[0]).toMatchObject({ delivered: true, read: true });
  });

  it("sends a message using the existing payload and updates conversation history", async () => {
    state.conversations = [makeContact()];
    props.conversations = state.conversations;
    socket.emit.mockImplementation((event, payload, callback) => {
      if (event === "send_message") callback(null, { success: true, message: makeMessage({ sender_id: USER_ID, receiver_id: PEER_ID }) });
    });
    const { result } = renderHook(() => useChatSocket(props));

    let response;
    await act(async () => {
      response = await result.current.sendMessage(PEER_ID, "Hello");
    });

    expect(socket.emit).toHaveBeenCalledWith("stop_typing", { receiverId: PEER_ID });
    expect(socket.timeout).toHaveBeenCalledWith(10000);
    expect(socket.emit).toHaveBeenCalledWith("send_message", { receiverId: PEER_ID, content: "Hello" }, expect.any(Function));
    expect(response.ok).toBe(true);
    expect(state.conversations[0].messages[0]).toMatchObject({ from: "me", text: "Hello" });
  });

  it("reports authentication socket errors to the application", async () => {
    const { result } = renderHook(() => useChatSocket(props));

    act(() => socket.fire("connect_error", new Error("Invalid or expired token")));

    expect(props.onSessionExpired).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(result.current.socketStatus).toBe("connecting"));
  });

  it("disconnects old listeners when the token changes and ignores old user events", () => {
    const { rerender } = renderHook((hookProps) => useChatSocket(hookProps), { initialProps: props });
    const oldHandlers = socket.handlers.get("receive_message");
    const oldReceiveHandler = [...oldHandlers][0];

    rerender({ ...props, token: "token-b" });

    expect(mockSocketService.connect).toHaveBeenLastCalledWith({ userId: USER_ID, token: "token-b" });
    expect(oldHandlers.size).toBe(0);
    expect(replacementSocket.handlers.get("receive_message").size).toBe(1);
    expect(mockSocketService.release).toHaveBeenCalledWith(`${USER_ID}:token-a`);

    act(() => socket.fire("receive_message", makeMessage()));
    expect(updateConversations).not.toHaveBeenCalled();
    expect(replacementSocket.handlers.get("receive_message").has(oldReceiveHandler)).toBe(false);
  });

  it("releases the prior user session before connecting the next user", () => {
    const { rerender } = renderHook((hookProps) => useChatSocket(hookProps), { initialProps: props });
    const oldReceiveHandler = [...socket.handlers.get("receive_message")][0];

    rerender({ ...props, user: { id: "44444444-4444-4444-8444-444444444444" } });

    expect(mockSocketService.release).toHaveBeenCalledWith(`${USER_ID}:token-a`);
    expect(socket.handlers.get("receive_message").size).toBe(0);
    expect(replacementSocket.handlers.get("receive_message").size).toBe(1);
    expect(replacementSocket.handlers.get("receive_message").has(oldReceiveHandler)).toBe(false);
  });
});
