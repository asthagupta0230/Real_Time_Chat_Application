import { useCallback, useEffect, useRef, useState } from "react";
import {
  makeInitials,
  normalizeContact,
  withMessages,
} from "../../conversations/utils/conversationUtils.js";
import { toUiMessage } from "../utils/messageMapper.js";
import { socketService } from "../services/socketService.js";

const TYPING_TIMEOUT = 1400;

export default function useChatSocket({
  user,
  token,
  authStatus,
  activeId,
  conversations,
  isConversationVisible,
  updateConversations,
  updateOnlineUsers,
  onSessionExpired,
}) {
  const userId = user?.id && token ? String(user.id) : null;
  const [socketStatus, setSocketStatus] = useState("offline");
  const [typingUserId, setTypingUserId] = useState("");
  const socketRef = useRef(null);
  const typingTimerRef = useRef(null);
  const messageStatusRef = useRef(new Map());
  const renderedMessageIdsRef = useRef(new Map());
  const readAcknowledgedIdsRef = useRef(new Set());
  const currentRef = useRef({});
  currentRef.current = {
    user,
    userId,
    token,
    activeId,
    conversations,
    isConversationVisible,
    updateConversations,
    updateOnlineUsers,
    onSessionExpired,
  };

  const clearTypingTimer = useCallback(() => {
    if (typingTimerRef.current) {
      window.clearTimeout(typingTimerRef.current);
      typingTimerRef.current = null;
    }
  }, []);

  const flushRenderedReadMessages = useCallback(() => {
    const current = currentRef.current;
    const socket = socketRef.current;
    if (!current.userId || !socket?.connected || !current.activeId || !current.isConversationVisible) return;
    if (document.visibilityState !== "visible") return;

    const conversationId = current.activeId;
    const renderedIds = renderedMessageIdsRef.current.get(conversationId);
    if (!renderedIds?.size) return;
    const conversation = current.conversations.find((item) => item.id === conversationId);
    if (!conversation) return;
    const unreadIds = conversation.messages
      .filter((message) => message.from === "them"
        && !message.read
        && renderedIds.has(String(message.id))
        && !readAcknowledgedIdsRef.current.has(String(message.id)))
      .map((message) => String(message.id));
    if (!unreadIds.length) return;

    const ownerId = current.userId;
    const acknowledgeBatch = (messageIds) => {
      messageIds.forEach((id) => readAcknowledgedIdsRef.current.add(id));
      socket.emit("mark_messages_read", { senderId: conversationId, messageIds }, (response) => {
        if (currentRef.current.userId !== ownerId || currentRef.current.token !== current.token) return;
        if (!response?.success) {
          messageIds.forEach((id) => readAcknowledgedIdsRef.current.delete(id));
          return;
        }

        const readIds = new Set(messageIds);
        currentRef.current.updateConversations(ownerId, (items) => items.map((item) => {
          if (item.id !== conversationId) return item;
          let unreadCount = item.unreadCount || 0;
          const messages = item.messages.map((message) => {
            if (!readIds.has(String(message.id)) || message.read) return message;
            unreadCount = Math.max(0, unreadCount - 1);
            return { ...message, delivered: true, read: true, readAt: new Date().toISOString() };
          });
          return withMessages({ ...item, unreadCount }, messages);
        }));
      });
    };
    for (let index = 0; index < unreadIds.length; index += 100) {
      acknowledgeBatch(unreadIds.slice(index, index + 100));
    }
  }, []);

  const reportRenderedMessages = useCallback((conversationId, messageIds) => {
    renderedMessageIdsRef.current.set(
      conversationId,
      new Set(messageIds.map(String)),
    );
    flushRenderedReadMessages();
  }, [flushRenderedReadMessages]);

  useEffect(() => {
    if (activeId) setTypingUserId("");
    clearTypingTimer();
  }, [activeId, clearTypingTimer]);

  useEffect(() => {
    if (authStatus !== "signed-in" || !userId || !token) {
      socketRef.current = null;
      setSocketStatus("offline");
      setTypingUserId("");
      messageStatusRef.current.clear();
      renderedMessageIdsRef.current.clear();
      readAcknowledgedIdsRef.current.clear();
      clearTypingTimer();
      return undefined;
    }

    const sessionKey = `${userId}:${token}`;
    const socket = socketService.connect({ userId, token });
    if (!socket) return undefined;
    socketRef.current = socket;
    const isCurrentSession = () => currentRef.current.userId === userId && currentRef.current.token === token;
    const unsubscribeStatus = socketService.subscribeToConnectionStatus(setSocketStatus);

    const onConnect = () => {
      if (!isCurrentSession()) return;
      socket.emit("get_online_users", (response) => {
        if (!isCurrentSession() || !response?.success) return;
        currentRef.current.updateOnlineUsers(userId, new Set((response.onlineUsers || []).map(String)));
      });
      flushRenderedReadMessages();
    };
    const onDisconnect = () => {
      if (isCurrentSession()) setTypingUserId("");
    };
    const onConnectError = (error) => {
      if (!isCurrentSession() || !/auth|token|expired/i.test(error?.message || "")) return;
      currentRef.current.onSessionExpired?.();
    };
    const onUserOnline = ({ userId: peerId } = {}) => {
      if (!isCurrentSession() || !peerId) return;
      currentRef.current.updateOnlineUsers(userId, (current) => new Set([...current, String(peerId)]));
      currentRef.current.updateConversations(userId, (items) => items.map((contact) => contact.id === String(peerId)
        ? { ...contact, lastSeen: null }
        : contact));
    };
    const onUserOffline = ({ userId: peerId, lastSeen } = {}) => {
      if (!isCurrentSession() || !peerId) return;
      currentRef.current.updateOnlineUsers(userId, (current) => {
        const next = new Set(current);
        next.delete(String(peerId));
        return next;
      });
      currentRef.current.updateConversations(userId, (items) => items.map((contact) => contact.id === String(peerId)
        ? { ...contact, lastSeen: lastSeen || new Date().toISOString() }
        : contact));
    };
    const onMessageStatus = ({ messageId, status, deliveredAt } = {}) => {
      if (!isCurrentSession()) return;
      const id = String(messageId);
      messageStatusRef.current.set(id, {
        ...messageStatusRef.current.get(id),
        delivered: status === "delivered",
        deliveredAt,
      });
      currentRef.current.updateConversations(userId, (items) => items.map((contact) => withMessages(contact, contact.messages.map((message) => String(message.id) === id
        ? { ...message, delivered: status === "delivered" || message.delivered, deliveredAt: deliveredAt || message.deliveredAt }
        : message))));
    };
    const onMessagesRead = ({ messageIds, readAt } = {}) => {
      if (!isCurrentSession()) return;
      const readIds = new Set((messageIds || []).map(String));
      readIds.forEach((id) => messageStatusRef.current.set(id, {
        ...messageStatusRef.current.get(id),
        delivered: true,
        read: true,
        readAt,
      }));
      currentRef.current.updateConversations(userId, (items) => items.map((contact) => withMessages(contact, contact.messages.map((message) => readIds.has(String(message.id))
        ? { ...message, delivered: true, read: true, readAt: readAt || new Date().toISOString() }
        : message))));
    };
    const onTyping = ({ userId: peerId } = {}) => {
      if (isCurrentSession()) setTypingUserId(String(peerId || ""));
    };
    const onStopTyping = ({ userId: peerId } = {}) => {
      if (!isCurrentSession()) return;
      setTypingUserId((current) => current === String(peerId || "") ? "" : current);
    };
    const onReceiveMessage = (record) => {
      if (!isCurrentSession() || !record?.sender_id || !record?.receiver_id) return;
      const senderId = String(record.sender_id);
      const receiverId = String(record.receiver_id);
      const otherId = senderId === userId ? receiverId : senderId;
      const message = toUiMessage(record, currentRef.current.user?.id);
      if (receiverId === userId) {
        socket.emit("message_delivered_ack", { messageId: record.id });
      }
      const senderName = String(record.sender_username || "").trim();
      currentRef.current.updateConversations(userId, (items) => {
        let contact = items.find((item) => item.id === otherId);
        if (!contact) {
          const shortId = otherId.slice(0, 8);
          contact = normalizeContact({
            id: otherId,
            name: senderName || `Account ${shortId}`,
            nameSource: senderName ? "server" : "auto",
            role: senderName ? "Contact" : "Added from an incoming message",
            addedAt: message.createdAt,
          }, items.length);
        } else if (senderName && contact.nameSource === "auto") {
          contact = {
            ...contact,
            name: senderName,
            initials: makeInitials(senderName),
            nameSource: "server",
            role: "Contact",
          };
        }
        const isNewMessage = !contact.messages.some((item) => String(item.id) === String(message.id));
        const nextContact = withMessages({
          ...contact,
          unreadCount: message.from === "them" && !message.read && isNewMessage
            ? (contact.unreadCount || 0) + 1
            : (contact.unreadCount || 0),
        }, contact.messages, [message]);
        return items.some((item) => item.id === otherId)
          ? items.map((item) => item.id === otherId ? nextContact : item)
          : [nextContact, ...items];
      });
    };

    const listeners = [
      ["connect", onConnect],
      ["disconnect", onDisconnect],
      ["connect_error", onConnectError],
      ["user_online", onUserOnline],
      ["user_offline", onUserOffline],
      ["message_status", onMessageStatus],
      ["messages_read", onMessagesRead],
      ["typing", onTyping],
      ["stop_typing", onStopTyping],
      ["receive_message", onReceiveMessage],
    ];
    listeners.forEach(([event, listener]) => socket.on(event, listener));
    const onWindowFocus = () => flushRenderedReadMessages();
    const onVisibilityChange = () => flushRenderedReadMessages();
    window.addEventListener("focus", onWindowFocus);
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      listeners.forEach(([event, listener]) => socket.off(event, listener));
      window.removeEventListener("focus", onWindowFocus);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      unsubscribeStatus();
      if (socketRef.current === socket) socketRef.current = null;
      setTypingUserId("");
      messageStatusRef.current.clear();
      renderedMessageIdsRef.current.clear();
      readAcknowledgedIdsRef.current.clear();
      clearTypingTimer();
      socketService.release(sessionKey);
    };
  }, [authStatus, clearTypingTimer, flushRenderedReadMessages, token, userId]);

  const updateTyping = useCallback((receiverId, value) => {
    const socket = socketRef.current;
    if (!socket?.connected || !receiverId) return;
    if (value.trim()) {
      socket.emit("typing", { receiverId });
      clearTypingTimer();
      typingTimerRef.current = window.setTimeout(() => {
        if (socketRef.current === socket && socket.connected) socket.emit("stop_typing", { receiverId });
        typingTimerRef.current = null;
      }, TYPING_TIMEOUT);
    } else {
      socket.emit("stop_typing", { receiverId });
      clearTypingTimer();
    }
  }, [clearTypingTimer]);

  const sendMessage = useCallback((receiverId, content) => {
    const socket = socketRef.current;
    if (!socket?.connected || !receiverId) return Promise.resolve({ ok: false, reason: "disconnected" });
    clearTypingTimer();
    socket.emit("stop_typing", { receiverId });
    const ownerId = currentRef.current.userId;
    const ownerToken = currentRef.current.token;
    return new Promise((resolve) => {
      socket.timeout(10000).emit("send_message", { receiverId, content }, (timeoutError, response) => {
        if (socketRef.current !== socket || currentRef.current.userId !== ownerId || currentRef.current.token !== ownerToken) {
          resolve({ ok: false, reason: "stale" });
          return;
        }
        if (timeoutError) {
          resolve({ ok: false, reason: "timeout" });
          return;
        }
        if (!response?.success || !response.message) {
          resolve({ ok: false, reason: "server", message: response?.message });
          return;
        }
        const message = toUiMessage(response.message, currentRef.current.user?.id);
        const messageId = String(message.id);
        const earlyStatus = messageStatusRef.current.get(messageId);
        if (earlyStatus) {
          Object.assign(message, earlyStatus);
          messageStatusRef.current.delete(messageId);
        }
        currentRef.current.updateConversations(ownerId, (items) => items.map((contact) => contact.id === receiverId
          ? withMessages(contact, contact.messages, [message])
          : contact));
        resolve({ ok: true, message });
      });
    });
  }, [clearTypingTimer]);

  return {
    socketStatus,
    typingUserId,
    sendMessage,
    updateTyping,
    reportRenderedMessages,
  };
}
