import { useEffect, useMemo, useRef, useState } from "react";
import { io } from "socket.io-client";
import {
  ArrowLeft,
  ArrowRight,
  ChevronRight,
  Check,
  Copy,
  Info,
  LogOut,
  MessageCircle,
  Pin,
  Moon,
  PencilLine,
  Plus,
  Search,
  Send,
  Sun,
  UsersRound,
  X,
} from "lucide-react";
import AuthScreen from "./components/AuthScreen.jsx";
import MessageBubble from "./components/MessageBubble.jsx";
import DateSeparator from "./components/chat/DateSeparator.jsx";
import TypingIndicator from "./components/chat/TypingIndicator.jsx";
import { API_URL, api, toUiMessage } from "./lib/api.js";

const SESSION_KEY = "still.session";
const CONTACTS_KEY = "still.contacts";
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const AVATAR_COLORS = ["avatar-peach", "avatar-blue", "avatar-lilac", "avatar-olive", "avatar-rose"];

function readSession() {
  try {
    const stored = sessionStorage.getItem(SESSION_KEY);
    return stored ? JSON.parse(stored) : null;
  } catch {
    return null;
  }
}

function makeInitials(name) {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase() || "?";
}

function sortMessages(messages) {
  const byId = new Map();
  for (const message of messages) byId.set(String(message.id), message);
  return [...byId.values()].sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
}

function withMessages(contact, messages) {
  const sorted = sortMessages(messages);
  const last = sorted.at(-1);
  return {
    ...contact,
    messages: sorted,
    preview: last ? `${last.from === "me" ? "You: " : ""}${last.text}` : "No messages yet",
    lastActivity: last?.createdAt || contact.addedAt,
    time: last?.time || "New",
  };
}

function applySenderName(contact, messages) {
  if (contact.nameSource !== "auto") return contact;
  const senderName = messages.find((message) => message.from === "them" && message.senderName)?.senderName;
  if (!senderName) return contact;
  return {
    ...contact,
    name: senderName,
    initials: makeInitials(senderName),
    nameSource: "server",
    role: contact.role === "Added from an incoming message" ? "Contact" : contact.role,
  };
}

function normalizeContact(contact, index = 0) {
  const id = String(contact.id || "").toLowerCase();
  const name = contact.name || `Account ${id.slice(0, 8)}`;
  const normalizedName = name.trim().toLowerCase();
  const isGeneratedName = contact.role === "Added from an incoming message"
    || name.startsWith(`Account ${id.slice(0, 8)}`)
    || normalizedName === id
    || normalizedName === id.slice(0, 8)
    || UUID_PATTERN.test(normalizedName);
  return {
    id,
    name,
    nameSource: contact.nameSource || (isGeneratedName ? "auto" : "local"),
    initials: contact.initials || makeInitials(name),
    color: contact.color || AVATAR_COLORS[index % AVATAR_COLORS.length],
    role: contact.role || "Contact",
    pinned: Boolean(contact.pinned),
    addedAt: contact.addedAt || new Date().toISOString(),
    messages: [],
    unreadCount: Number(contact.unreadCount || 0),
    lastSeen: contact.lastSeen || null,
    preview: "No messages yet",
    time: "New",
  };
}

function getContactsFromStorage(userId) {
  try {
    const stored = localStorage.getItem(`${CONTACTS_KEY}.${userId}`);
    const contacts = stored ? JSON.parse(stored) : [];
    return Array.isArray(contacts) ? contacts.map(normalizeContact) : [];
  } catch {
    return [];
  }
}

function Avatar({ person, size = "md", online = false }) {
  return (
    <div role="img" aria-label={person.name} className={`avatar ${person.color || "avatar-olive"} avatar-${size} relative shrink-0`}>
      <span>{person.initials}</span>
      {online && <i className="online-dot" aria-label="Online" />}
    </div>
  );
}

function IconButton({ label, children, onClick, className = "" }) {
  return <button type="button" aria-label={label} title={label} onClick={onClick} className={`focus-ring icon-button ${className}`}>{children}</button>;
}

function App() {
  const [session, setSession] = useState(readSession);
  const [theme, setTheme] = useState(() => localStorage.getItem("still.theme") === "midnight" ? "midnight" : "paper");
  const [authStatus, setAuthStatus] = useState(() => readSession()?.token ? "checking" : "signed-out");
  const [user, setUser] = useState(null);
  const [conversations, setConversations] = useState([]);
  const [loadedUserId, setLoadedUserId] = useState(null);
  const [activeId, setActiveId] = useState("");
  const [onlineUsers, setOnlineUsers] = useState(() => new Set());
  const [socketStatus, setSocketStatus] = useState("offline");
  const [typingUserId, setTypingUserId] = useState("");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [mobileChatOpen, setMobileChatOpen] = useState(false);
  const [modal, setModal] = useState(null);
  const [notice, setNotice] = useState("");
  const [contactName, setContactName] = useState("");
  const [contactId, setContactId] = useState("");
  const [contactNote, setContactNote] = useState("");
  const [contactError, setContactError] = useState("");
  const [isAddingContact, setIsAddingContact] = useState(false);
  const [historyLoadingIds, setHistoryLoadingIds] = useState(() => new Set());
  const [historyErrors, setHistoryErrors] = useState({});
  const [historyHasMore, setHistoryHasMore] = useState({});
  const [loadingOlder, setLoadingOlder] = useState(false);
  const socketRef = useRef(null);
  const messageEndRef = useRef(null);
  const chatScrollRef = useRef(null);
  const preserveOlderScrollRef = useRef(null);
  const composerRef = useRef(null);
  const typingTimerRef = useRef(null);
  const messageStatusRef = useRef(new Map());
  const activeIdRef = useRef(activeId);
  activeIdRef.current = activeId;

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("still.theme", theme);
  }, [theme]);

  const activeConversation = conversations.find((conversation) => conversation.id === activeId) || null;
  const isLoadingContacts = Boolean(user?.id && loadedUserId !== String(user.id));
  const onlineCount = conversations.filter((conversation) => onlineUsers.has(conversation.id)).length;
  const visibleConversations = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    return conversations
      .filter((conversation) => filter !== "online" || onlineUsers.has(conversation.id))
      .filter((conversation) => !normalizedQuery || `${conversation.name} ${conversation.id} ${conversation.preview}`.toLowerCase().includes(normalizedQuery))
      .sort((a, b) => Number(b.pinned) - Number(a.pinned) || new Date(b.lastActivity || b.addedAt).getTime() - new Date(a.lastActivity || a.addedAt).getTime());
  }, [conversations, filter, onlineUsers, query]);

  useEffect(() => {
    if (!session?.token) {
      setAuthStatus("signed-out");
      setUser(null);
      return undefined;
    }
    let cancelled = false;
    setAuthStatus("checking");
    api.profile(session.token).then(({ user: profile }) => {
      if (cancelled) return;
      sessionStorage.setItem(SESSION_KEY, JSON.stringify({ ...session, user: profile }));
      setUser(profile);
      setAuthStatus("signed-in");
    }).catch((error) => {
      if (cancelled) return;
      if (session.user && error.status !== 401 && error.status !== 404) {
        setUser(session.user);
        setAuthStatus("signed-in");
        setNotice("The server couldn’t verify your profile. Trying the saved account while it reconnects.");
        return;
      }
      sessionStorage.removeItem(SESSION_KEY);
      setSession(null);
      setUser(null);
      setAuthStatus("signed-out");
    });
    return () => { cancelled = true; };
  }, [session?.token]);

  useEffect(() => {
    if (authStatus !== "signed-in" || !user?.id || !session?.token) return undefined;
    let cancelled = false;
    const currentUserId = String(user.id);
    setLoadedUserId(null);
    setHistoryErrors({});
    const initialContacts = getContactsFromStorage(currentUserId);
    setConversations(initialContacts);
    setActiveId((previous) => initialContacts.some((item) => item.id === previous) ? previous : initialContacts[0]?.id || "");
    if (initialContacts.length === 0) {
      setLoadedUserId(currentUserId);
      return undefined;
    }

    Promise.all(initialContacts.map(async (contact) => {
      const [history, profile] = await Promise.all([
        api.messages(session.token, contact.id)
          .then((response) => ({ messages: (response.messages || []).map((item) => toUiMessage(item, currentUserId)), hasMore: Boolean(response.hasMore) }))
          .catch((error) => ({ messages: null, error: error.message, hasMore: false })),
        api.user(session.token, contact.id).then((response) => response.user).catch(() => null),
      ]);
      const nameFromMessage = history.messages?.find((message) => message.from === "them" && message.senderName)?.senderName;
      const serverName = profile?.username || nameFromMessage;
      return {
        contactId: contact.id,
        name: contact.nameSource === "auto" ? serverName : null,
        isOnline: Boolean(profile?.is_online),
        lastSeen: profile?.last_seen || null,
        messages: history.messages,
        unreadCount: history.messages ? history.messages.filter((message) => message.from === "them" && !message.read).length : 0,
        hasMore: Boolean(history.hasMore),
        error: history.error,
      };
    })).then((results) => {
      if (cancelled) return;
      setConversations((current) => initialContacts.map((contact) => {
        const result = results.find((item) => item.contactId === contact.id);
        const resolvedContact = {
          ...contact,
          ...(result?.name ? { name: result.name, initials: makeInitials(result.name), nameSource: "server", role: contact.role === "Added from an incoming message" ? "Contact" : contact.role } : {}),
          ...(result ? { lastSeen: result.lastSeen } : {}),
        };
        const liveMessages = current.find((item) => item.id === contact.id)?.messages || [];
        if (!result || result.messages === null) return withMessages(resolvedContact, liveMessages);
        const mergedMessages = [...result.messages, ...liveMessages];
        const unreadCount = mergedMessages.filter((message) => message.from === "them" && !message.read).length;
        return withMessages({ ...resolvedContact, unreadCount }, mergedMessages);
      }));
      setHistoryErrors(Object.fromEntries(results.filter((item) => item.error).map((item) => [item.contactId, item.error])));
      setHistoryHasMore(Object.fromEntries(results.map((item) => [item.contactId, Boolean(item.hasMore)])));
      setLoadedUserId(currentUserId);
    });

    return () => { cancelled = true; };
  }, [authStatus, session?.token, user?.id]);

  useEffect(() => {
    if (!user?.id || loadedUserId !== String(user.id) || authStatus !== "signed-in") return;
    const contactsToSave = conversations.map(({ messages, preview, time, lastActivity, ...contact }) => contact);
    localStorage.setItem(`${CONTACTS_KEY}.${user.id}`, JSON.stringify(contactsToSave));
  }, [authStatus, conversations, loadedUserId, user?.id]);

  useEffect(() => {
    if (!session?.token || !user?.id || authStatus !== "signed-in") return undefined;
    const socket = io(API_URL, { auth: { token: session.token } });
    socketRef.current = socket;
    setSocketStatus("connecting");

    socket.on("connect", () => {
      setSocketStatus("connected");
      socket.emit("get_online_users", (response) => {
        if (response?.success) setOnlineUsers(new Set((response.onlineUsers || []).map(String)));
      });
      const currentlyOpenId = activeIdRef.current;
      if (currentlyOpenId) {
        socket.emit("mark_conversation_read", { senderId: currentlyOpenId });
        setConversations((items) => items.map((item) => item.id === currentlyOpenId
          ? { ...item, unreadCount: 0, messages: item.messages.map((message) => message.from === "them" ? { ...message, read: true } : message) }
          : item));
      }
    });
    socket.on("disconnect", () => setSocketStatus("offline"));
    socket.on("connect_error", (error) => {
      setSocketStatus("error");
      if (/auth|token|expired/i.test(error.message || "")) setNotice("Your session expired. Sign in again to reconnect.");
    });
    socket.on("user_online", ({ userId }) => {
      if (userId) {
        setOnlineUsers((current) => new Set([...current, String(userId)]));
        setConversations((items) => items.map((contact) => contact.id === String(userId) ? { ...contact, lastSeen: null } : contact));
      }
    });
    socket.on("user_offline", ({ userId, lastSeen }) => {
      if (userId) {
        setOnlineUsers((current) => {
          const next = new Set(current);
          next.delete(String(userId));
          return next;
        });
        setConversations((items) => items.map((contact) => contact.id === String(userId) ? { ...contact, lastSeen: lastSeen || new Date().toISOString() } : contact));
      }
    });
    socket.on("message_status", ({ messageId, status, deliveredAt }) => {
      messageStatusRef.current.set(String(messageId), { ...messageStatusRef.current.get(String(messageId)), delivered: status === "delivered", deliveredAt });
      setConversations((items) => items.map((contact) => withMessages(contact, contact.messages.map((message) => String(message.id) === String(messageId)
        ? { ...message, delivered: status === "delivered" || message.delivered, deliveredAt: deliveredAt || message.deliveredAt }
        : message))));
    });
    socket.on("messages_read", ({ messageIds, readAt }) => {
      const readIds = new Set((messageIds || []).map(String));
      readIds.forEach((id) => messageStatusRef.current.set(id, { ...messageStatusRef.current.get(id), delivered: true, read: true, readAt }));
      setConversations((items) => items.map((contact) => withMessages(contact, contact.messages.map((message) => readIds.has(String(message.id))
        ? { ...message, delivered: true, read: true, readAt: readAt || new Date().toISOString() }
        : message))));
    });
    socket.on("typing", ({ userId }) => setTypingUserId(String(userId || "")));
    socket.on("stop_typing", ({ userId }) => setTypingUserId((current) => current === String(userId || "") ? "" : current));
    socket.on("receive_message", (record) => {
      if (!record?.sender_id || !record?.receiver_id) return;
      const senderId = String(record.sender_id);
      const receiverId = String(record.receiver_id);
      const otherId = senderId === String(user.id) ? receiverId : senderId;
      const message = toUiMessage(record, user.id);
      if (receiverId === String(user.id)) {
        socket.emit("message_delivered_ack", { messageId: record.id });
        if (activeIdRef.current === otherId) socket.emit("mark_messages_read", { senderId: otherId, messageIds: [record.id] });
      }
      const senderName = String(record.sender_username || "").trim();
      setConversations((current) => {
        let contact = current.find((item) => item.id === otherId);
        if (!contact) {
          const shortId = otherId.slice(0, 8);
          contact = normalizeContact({
            id: otherId,
            name: senderName || `Account ${shortId}`,
            nameSource: senderName ? "server" : "auto",
            role: senderName ? "Contact" : "Added from an incoming message",
            addedAt: message.createdAt,
          }, current.length);
        } else if (senderName && contact.nameSource === "auto") {
          contact = { ...contact, name: senderName, initials: makeInitials(senderName), nameSource: "server", role: "Contact" };
        }
        const isCurrentConversation = activeIdRef.current === otherId;
        const nextContact = withMessages({ ...contact, unreadCount: message.from === "them" && !isCurrentConversation ? (contact.unreadCount || 0) + 1 : (contact.unreadCount || 0) }, [...contact.messages, message]);
        return current.some((item) => item.id === otherId)
          ? current.map((item) => item.id === otherId ? nextContact : item)
          : [nextContact, ...current];
      });
      setActiveId((current) => current || otherId);
    });

    return () => {
      socket.removeAllListeners();
      socket.disconnect();
      if (socketRef.current === socket) socketRef.current = null;
      setSocketStatus("offline");
    };
  }, [authStatus, session?.token, user?.id]);

  useEffect(() => {
    if (!notice) return undefined;
    const timer = window.setTimeout(() => setNotice(""), 3500);
    return () => window.clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    if (!modal) return undefined;
    const handleEscape = (event) => { if (event.key === "Escape") setModal(null); };
    window.addEventListener("keydown", handleEscape);
    return () => window.removeEventListener("keydown", handleEscape);
  }, [modal]);

  useEffect(() => {
    if (preserveOlderScrollRef.current && chatScrollRef.current) {
      const scroller = chatScrollRef.current;
      const previous = preserveOlderScrollRef.current;
      window.requestAnimationFrame(() => {
        scroller.scrollTop = previous.scrollTop + (scroller.scrollHeight - previous.scrollHeight);
      });
      preserveOlderScrollRef.current = null;
      return;
    }
    messageEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [activeId, activeConversation?.messages.length]);

  useEffect(() => {
    if (!activeId || !socketRef.current?.connected) return;
    const conversation = conversations.find((item) => item.id === activeId);
    const unreadIds = (conversation?.messages || []).filter((message) => message.from === "them" && !message.read).map((message) => message.id);
    if (conversation?.unreadCount || unreadIds.length) {
      socketRef.current.emit("mark_conversation_read", { senderId: activeId });
      setConversations((items) => items.map((item) => item.id === activeId ? { ...item, unreadCount: 0, messages: item.messages.map((message) => message.from === "them" ? { ...message, read: true } : message) } : item));
    }
  }, [activeId, conversations.length, activeConversation?.messages.length]);

  useEffect(() => {
    if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current);
    setTypingUserId("");
    return () => { if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current); };
  }, [activeId]);

  const handleLogin = async (credentials) => {
    const result = await api.login(credentials);
    if (!result.token || !result.user) throw new Error("The server did not return a sign-in token.");
    const nextSession = { token: result.token, user: result.user };
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(nextSession));
    setConversations([]);
    setLoadedUserId(null);
    setSession(nextSession);
    setUser(result.user);
    setAuthStatus("signed-in");
  };

  const handleRegister = (details) => api.register(details);

  const logout = () => {
    socketRef.current?.disconnect();
    sessionStorage.removeItem(SESSION_KEY);
    setSession(null);
    setUser(null);
    setConversations([]);
    setOnlineUsers(new Set());
    setLoadedUserId(null);
    setActiveId("");
    setAuthStatus("signed-out");
    setModal(null);
    setNotice("");
  };

  const selectConversation = (id) => {
    const conversation = conversations.find((item) => item.id === id);
    if (conversation?.unreadCount || (conversation?.messages || []).some((message) => message.from === "them" && !message.read)) {
      socketRef.current?.emit("mark_conversation_read", { senderId: id });
    }
    setConversations((items) => items.map((item) => item.id === id ? { ...item, unreadCount: 0 } : item));
    setActiveId(id);
    setMobileChatOpen(true);
    setDraft("");
  };

  const addContact = async (event) => {
    event.preventDefault();
    const id = contactId.trim().toLowerCase();
    if (!UUID_PATTERN.test(id)) return setContactError("Enter a valid account UUID.");
    if (id === String(user.id).toLowerCase()) return setContactError("You can’t start a conversation with your own account.");
    if (conversations.some((conversation) => conversation.id === id)) return setContactError("That account is already in your conversations.");

    setContactError("");
    setIsAddingContact(true);
    let contactAdded = false;
    try {
      const { user: peer } = await api.user(session.token, id);
      if (!peer?.username) throw new Error("The server couldn’t find a username for that account.");

      const newContact = normalizeContact({
        id,
        name: peer.username,
        nameSource: "server",
        initials: makeInitials(peer.username),
        role: contactNote.trim() || "Contact",
        color: AVATAR_COLORS[conversations.length % AVATAR_COLORS.length],
        addedAt: new Date().toISOString(),
      }, conversations.length);
      setConversations((current) => [newContact, ...current]);
      contactAdded = true;
      setActiveId(id);
      setMobileChatOpen(true);
      setHistoryLoadingIds((current) => new Set([...current, id]));
      setContactId("");
      setContactNote("");
      setModal(null);

      const response = await api.messages(session.token, id);
      const messages = (response.messages || []).map((message) => toUiMessage(message, user.id));
      setHistoryHasMore((current) => ({ ...current, [id]: Boolean(response.hasMore) }));
      setConversations((current) => current.map((contact) => contact.id === id ? withMessages(contact, [...messages, ...contact.messages]) : contact));
      setHistoryErrors((current) => { const next = { ...current }; delete next[id]; return next; });
    } catch (error) {
      if (!contactAdded) {
        setContactError(error.message);
      } else {
        setHistoryErrors((current) => ({ ...current, [id]: error.message }));
        setNotice(error.message);
      }
    } finally {
      setHistoryLoadingIds((current) => { const next = new Set(current); next.delete(id); return next; });
      setIsAddingContact(false);
    }
  };

  const loadOlderHistory = async () => {
    if (!activeConversation || loadingOlder || !historyHasMore[activeConversation.id]) return;
    const oldest = activeConversation.messages[0];
    if (!oldest?.createdAt) return;
    const scroller = chatScrollRef.current;
    preserveOlderScrollRef.current = scroller
      ? { scrollHeight: scroller.scrollHeight, scrollTop: scroller.scrollTop }
      : null;
    setLoadingOlder(true);
    try {
      const response = await api.messages(session.token, activeConversation.id, { limit: 50, before: oldest.createdAt, beforeId: oldest.id });
      const older = (response.messages || []).map((item) => toUiMessage(item, user.id));
      setConversations((items) => items.map((contact) => contact.id === activeConversation.id ? withMessages(contact, [...older, ...contact.messages]) : contact));
      setHistoryHasMore((current) => ({ ...current, [activeConversation.id]: Boolean(response.hasMore) }));
    } catch (error) { setNotice(error.message); }
    finally { setLoadingOlder(false); }
  };

  const retryHistory = async (conversationId) => {
    setHistoryErrors((current) => { const next = { ...current }; delete next[conversationId]; return next; });
    setHistoryLoadingIds((current) => new Set([...current, conversationId]));
    try {
      const response = await api.messages(session.token, conversationId);
      const messages = (response.messages || []).map((message) => toUiMessage(message, user.id));
      setHistoryHasMore((current) => ({ ...current, [conversationId]: Boolean(response.hasMore) }));
      setConversations((current) => current.map((contact) => contact.id === conversationId
        ? withMessages(applySenderName(contact, messages), [...messages, ...contact.messages])
        : contact));
    } catch (error) {
      setHistoryErrors((current) => ({ ...current, [conversationId]: error.message }));
    } finally {
      setHistoryLoadingIds((current) => { const next = new Set(current); next.delete(conversationId); return next; });
    }
  };

  const sendMessage = () => {
    const content = draft.trim();
    const socket = socketRef.current;
    if (!content || !activeConversation || sending) return;
    if (content.length > 5000) return setNotice("Messages can contain up to 5,000 characters.");
    if (!socket?.connected) return setNotice("Live chat is disconnected. Reconnect before sending.");

    setSending(true);
    socket.emit("stop_typing", { receiverId: activeConversation.id });
    socket.timeout(10000).emit("send_message", { receiverId: activeConversation.id, content }, (timeoutError, response) => {
      setSending(false);
      if (timeoutError) return setNotice("The server didn’t confirm your message. Check the connection and try again.");
      if (!response?.success || !response.message) return setNotice(response?.message || "Couldn’t send this message.");
      const message = toUiMessage(response.message, user.id);
      const earlyStatus = messageStatusRef.current.get(String(message.id));
      if (earlyStatus) {
        Object.assign(message, earlyStatus);
        messageStatusRef.current.delete(String(message.id));
      }
      setConversations((current) => current.map((contact) => contact.id === activeConversation.id ? withMessages(contact, [...contact.messages, message]) : contact));
      setDraft("");
      if (composerRef.current) composerRef.current.style.height = "auto";
    });
  };

  const handleDraftChange = (value) => {
    setDraft(value);
    const socket = socketRef.current;
    if (!socket?.connected || !activeConversation) return;
    if (value.trim()) {
      socket.emit("typing", { receiverId: activeConversation.id });
      if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current);
      typingTimerRef.current = window.setTimeout(() => socket.emit("stop_typing", { receiverId: activeConversation.id }), 1400);
    } else {
      socket.emit("stop_typing", { receiverId: activeConversation.id });
      if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current);
    }
  };

  const togglePinned = () => {
    if (!activeConversation) return;
    setConversations((items) => items.map((item) => item.id === activeConversation.id ? { ...item, pinned: !item.pinned } : item));
    setNotice(activeConversation.pinned ? "Conversation unpinned" : "Conversation pinned");
  };

  const openRenameContact = () => {
    if (!activeConversation) return;
    setContactName(activeConversation.name);
    setContactError("");
    setModal("rename-contact");
  };

  const renameContact = (event) => {
    event.preventDefault();
    const name = contactName.trim();
    if (!name) return setContactError("Enter a display name.");
    const contactIdToRename = activeConversation?.id;
    if (!contactIdToRename) return;
    setConversations((current) => current.map((contact) => contact.id === contactIdToRename
      ? { ...contact, name, initials: makeInitials(name), nameSource: "local" }
      : contact));
    setModal(null);
    setNotice("Contact name updated on this device");
  };

  const removeContact = () => {
    if (!activeConversation) return;
    const removedId = activeConversation.id;
    const remaining = conversations.filter((item) => item.id !== removedId);
    setConversations(remaining);
    setActiveId(remaining[0]?.id || "");
    setHistoryErrors((current) => { const next = { ...current }; delete next[removedId]; return next; });
    setModal(null);
    setNotice("Contact removed from this device. Server message history was kept.");
  };

  const copyAccountId = async () => {
    try {
      await navigator.clipboard.writeText(activeConversation.id);
      setNotice("Account UUID copied");
    } catch {
      setNotice(activeConversation.id);
    }
  };

  if (authStatus === "checking") {
    return <main className="auth-checking"><span className="auth-spinner" /><p>Checking your session…</p></main>;
  }
  if (authStatus !== "signed-in" || !user) return <AuthScreen onLogin={handleLogin} onRegister={handleRegister} />;

  return (
    <div className="app-shell flex text-ink" data-theme={theme}>
      <nav className="app-topbar" aria-label="Workspace navigation">
        <button className="brand-mark focus-ring" aria-label="Still home" onClick={() => setMobileChatOpen(false)}>
          <span className="brand-letter" aria-hidden="true">ST</span>
        </button>
        <div className="topbar-brand-copy"><strong>Still</strong><span>MESSAGING</span></div>
        <div className="topbar-spacer" />
        <span className={`topbar-connection ${socketStatus === "connected" ? "topbar-connection-live" : ""}`}>
          <i />{socketStatus === "connected" ? "Connected" : socketStatus === "connecting" ? "Connecting" : "Offline"}
        </span>
        <div className="topbar-utilities">
          <button
            className="topbar-icon focus-ring"
            aria-label={theme === "paper" ? "Switch to midnight theme" : "Switch to paper theme"}
            title={theme === "paper" ? "Midnight theme" : "Paper theme"}
            onClick={() => setTheme((current) => current === "paper" ? "midnight" : "paper")}
          >
            {theme === "paper" ? <Moon size={18} /> : <Sun size={18} />}
          </button>
          <button className="topbar-account focus-ring" aria-label="Your account" title={user.username || "Your account"} onClick={() => setModal("profile")}>
            <span className="profile-avatar">{makeInitials(user.username || user.email || "U").slice(0, 1)}</span>
            <span>{user.username || "Account"}</span>
          </button>
        </div>
      </nav>

      <div className="app-workspace">
      <aside className={`conversation-sidebar flex w-[326px] shrink-0 flex-col border-r border-line bg-white ${mobileChatOpen ? "mobile-hidden" : ""}`} aria-label="Conversations">
        <div className="sidebar-heading flex items-center justify-between px-6 pb-5 pt-7">
          <div>
            <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[.19em] text-moss"><span className="status-spark" /> Workspace</div>
            <h1 className="mt-2 font-display text-[25px] font-bold tracking-[-.04em]">Inbox</h1>
          </div>
          <button className="focus-ring add-chat-button" aria-label="Start a new conversation" title="New conversation" onClick={() => { setContactError(""); setModal("add-contact"); }}><Plus size={17} /><span>New</span></button>
        </div>

        <div className="px-5">
          <label className="search-field flex items-center gap-2.5 rounded-xl px-3.5">
            <Search size={16} className="shrink-0 text-[#8c9790]" />
            <input aria-label="Search conversations" placeholder="Search conversations" value={query} onChange={(event) => setQuery(event.target.value)} />
            {query && <button type="button" className="focus-ring clear-search" aria-label="Clear search" onClick={() => setQuery("")}><X size={14} /></button>}
          </label>
          <div className="mt-4 flex items-center gap-2">
            <button className={`filter-chip focus-ring ${filter === "all" ? "filter-chip-active" : ""}`} onClick={() => setFilter("all")}>All <span>{conversations.length}</span></button>
            <button className={`filter-chip focus-ring ${filter === "online" ? "filter-chip-active" : ""}`} onClick={() => setFilter("online")}>Online <span>{onlineCount}</span></button>
          </div>
        </div>

        <div className="soft-scroll mt-5 flex-1 overflow-y-auto px-3 pb-3">
          <div className="conversation-section-label">Direct messages <span>{conversations.length}</span></div>
          {isLoadingContacts ? <div className="list-loading"><span className="auth-spinner" />Loading conversations</div> : visibleConversations.length === 0 ? (
            <div className="empty-search px-5 py-12 text-center">
              <div className="empty-search-icon mx-auto mb-3">{filter === "online" ? <UsersRound size={17} /> : <MessageCircle size={17} />}</div>
              <p className="font-semibold text-ink">{conversations.length ? "No conversations found" : "Start with someone you know"}</p>
              <p className="mt-1 text-xs leading-5 text-[#849089]">{conversations.length ? "Try another name, or show all conversations." : "Add their account UUID to load the conversation."}</p>
              {conversations.length ? <button className="mt-4 text-xs font-bold text-moss" onClick={() => { setQuery(""); setFilter("all"); }}>Show all conversations</button> : <button className="empty-add-button mt-4" onClick={() => { setContactError(""); setModal("add-contact"); }}><Plus size={14} /> Add a contact</button>}
            </div>
          ) : visibleConversations.map((conversation) => {
            const isOnline = onlineUsers.has(conversation.id);
            return <button key={conversation.id} onClick={() => selectConversation(conversation.id)} className={`focus-ring conversation-row flex w-full items-center gap-3 rounded-2xl px-3 py-3 text-left ${activeId === conversation.id ? "conversation-row-active" : ""}`} aria-current={activeId === conversation.id ? "page" : undefined}>
              <Avatar person={conversation} online={isOnline} size="lg" />
              <span className="min-w-0 flex-1">
                <span className="flex items-center justify-between gap-2">
                  <span className="truncate text-[13px] font-bold tracking-[-.01em]">{conversation.name}</span>
                  <span className="shrink-0 text-[10px] text-[#9ba49d]">{conversation.time}</span>
                </span>
                <span className="mt-1 flex items-center justify-between gap-2">
                  <span className="truncate text-xs text-[#89928c]">{conversation.preview}</span>
                  {conversation.unreadCount > 0 ? <span className="unread-badge" aria-label={`${conversation.unreadCount} unread messages`}>{conversation.unreadCount > 99 ? "99+" : conversation.unreadCount}</span> : conversation.pinned && <span className="pin-dot" aria-label="Pinned" />}
                </span>
              </span>
            </button>;
          })}
        </div>

      </aside>

      {activeConversation ? <main className={`chat-main flex min-w-0 flex-1 flex-col ${mobileChatOpen ? "mobile-visible" : ""}`}>
        <header className="chat-header flex h-[82px] shrink-0 items-center justify-between border-b border-line bg-white/90 px-7">
          <div className="flex min-w-0 items-center gap-3.5">
            <button className="mobile-back focus-ring" aria-label="Back to conversations" onClick={() => setMobileChatOpen(false)}><ArrowLeft size={18} /></button>
            <Avatar person={activeConversation} online={onlineUsers.has(activeConversation.id)} size="md" />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="truncate font-display text-[15px] font-bold tracking-[-.025em]">{activeConversation.name}</h2>
              </div>
              <p className="mt-0.5 truncate text-[11px] text-[#828e86]">{typingUserId === activeConversation.id ? "Typing…" : onlineUsers.has(activeConversation.id) ? "Online now" : activeConversation.lastSeen ? `Last seen ${new Date(activeConversation.lastSeen).toLocaleString()}` : "Offline · Account " + activeConversation.id.slice(0, 8)}</p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <IconButton label={detailsOpen ? "Close conversation details" : "Open conversation details"} onClick={() => setDetailsOpen((open) => !open)} className={`details-toggle ${detailsOpen ? "icon-button-selected" : ""}`}><Info size={17} /><span>Details</span></IconButton>
          </div>
        </header>

            <div ref={chatScrollRef} className="chat-wallpaper soft-scroll flex-1 overflow-y-auto px-5 pb-6 pt-6 sm:px-8">
          <div className="mx-auto flex w-full max-w-[790px] flex-col gap-4 pt-6">
            {historyHasMore[activeConversation.id] && !historyLoadingIds.has(activeConversation.id) && <button className="load-older-button self-center" onClick={loadOlderHistory} disabled={loadingOlder}>{loadingOlder ? "Loading older messages…" : "Load older messages"}</button>}
            {historyLoadingIds.has(activeConversation.id) ? <div className="list-loading chat-loading"><span className="auth-spinner" />Loading message history</div> : historyErrors[activeConversation.id] ? <div className="history-error" role="status"><p>Couldn’t load this conversation.</p><span>{historyErrors[activeConversation.id]}</span><button onClick={() => retryHistory(activeConversation.id)}>Try again</button></div> : activeConversation.messages.length === 0 ? (
              <div className="first-message-note mx-auto mt-12 max-w-[320px] rounded-2xl p-5 text-center">
                <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-[#e4efe7] text-moss"><MessageCircle size={18} /></div>
                <p className="font-display text-sm font-bold">A new conversation</p>
                <p className="mt-1.5 text-xs leading-5 text-[#7e8a82]">There are no saved messages with {activeConversation.name} yet. Send a note to begin.</p>
              </div>
            ) : activeConversation.messages.map((message, index) => {
              const previousMessage = activeConversation.messages[index - 1];
              const previousDay = previousMessage ? new Date(previousMessage.createdAt).toDateString() : "";
              const showDate = !previousMessage || new Date(message.createdAt).toDateString() !== previousDay;
              const showAvatar = message.from === "them" && (index === 0 || activeConversation.messages[index - 1].from !== "them");
              const grouped = Boolean(previousMessage && previousMessage.from === message.from);
              return <div key={message.id}>
                {showDate && <DateSeparator date={message.createdAt} />}
                <MessageBubble message={message} grouped={grouped} senderName={activeConversation.name} avatar={showAvatar ? <Avatar person={activeConversation} size="xs" /> : null} />
              </div>;
            })}
            {typingUserId === activeConversation.id && (
              <div className="typing-line" aria-live="polite">
                <Avatar person={activeConversation} size="xs" />
                <TypingIndicator name={activeConversation.name} />
              </div>
            )}
            <div ref={messageEndRef} />
          </div>
        </div>

        <div className="composer-wrap shrink-0 px-4 pb-5 pt-2 sm:px-8">
          <div className="mx-auto max-w-[790px]">
            <div className="composer flex items-end gap-2 rounded-2xl bg-white px-2.5 py-2.5">
              <textarea ref={composerRef} rows={1} maxLength={5000} aria-label={`Message ${activeConversation.name}`} placeholder={socketStatus === "connected" ? "Write a message…" : "Waiting for live connection…"} value={draft} onChange={(event) => handleDraftChange(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); sendMessage(); } }} onInput={(event) => { event.currentTarget.style.height = "auto"; event.currentTarget.style.height = `${Math.min(event.currentTarget.scrollHeight, 112)}px`; }} disabled={socketStatus !== "connected" || sending} />
              <button className={`send-button focus-ring ${draft.trim() && socketStatus === "connected" ? "send-button-ready" : ""}`} aria-label="Send message" onClick={sendMessage} disabled={!draft.trim() || socketStatus !== "connected" || sending}>{sending ? <span className="send-spinner" /> : <Send size={16} fill="currentColor" />}</button>
            </div>
            <p className="mt-2 text-center text-[10px] text-[#9ca59f]">Enter to send <span className="mx-1.5">·</span> Shift + Enter for a new line</p>
          </div>
        </div>
      </main> : <main className={`empty-main flex min-w-0 flex-1 items-center justify-center ${mobileChatOpen ? "mobile-visible" : ""}`}>
        <div className="empty-main-content text-center">
          <div className="empty-main-icon mx-auto"><MessageCircle size={22} /></div>
          <h2 className="mt-5 font-display text-xl font-bold">Your inbox is ready</h2>
          <p className="mx-auto mt-2 max-w-[300px] text-sm leading-6 text-[#87928b]">Choose a conversation to catch up, or start a new one with someone from your workspace.</p>
          <button className="modal-primary mx-auto mt-5 px-5" onClick={() => { setContactError(""); setModal("add-contact"); }}><Plus size={16} /> Add a contact</button>
          <p className="mt-4 text-[10px] text-[#9ca59f]">{socketStatus === "connected" ? "Live chat connected" : "Connecting to live chat…"}</p>
        </div>
      </main>}

      {activeConversation && detailsOpen && <aside className="details-panel flex w-[268px] shrink-0 flex-col border-l border-line bg-white">
        <div className="flex h-[82px] items-center justify-between border-b border-line px-5">
          <p className="text-xs font-bold uppercase tracking-[.14em] text-[#849088]">Details</p>
          <IconButton label="Close details" onClick={() => setDetailsOpen(false)}><X size={17} /></IconButton>
        </div>
        <div className="soft-scroll overflow-y-auto px-5 pb-6">
          <div className="flex flex-col items-center border-b border-line py-7 text-center">
            <Avatar person={activeConversation} online={onlineUsers.has(activeConversation.id)} size="xl" />
            <h3 className="mt-4 break-words font-display text-[16px] font-bold tracking-[-.025em]">{activeConversation.name}</h3>
            <p className="mt-1 text-xs text-[#89948d]">{activeConversation.role}</p>
            <p className="mt-2 text-[11px] font-medium text-moss">{onlineUsers.has(activeConversation.id) ? "Online now" : "Offline"}</p>
            <div className="mt-5 flex gap-2">
              <button className="detail-action focus-ring" onClick={togglePinned}><Pin size={14} />{activeConversation.pinned ? "Unpin" : "Pin"}</button>
            </div>
          </div>
          <div className="account-id-card mt-5">
            <p className="text-[10px] font-bold uppercase tracking-[.13em] text-[#9ba49e]">Account UUID</p>
            <p className="mt-2 break-all font-mono text-[10px] leading-5 text-[#536259]">{activeConversation.id}</p>
            <button className="mt-2 text-[10px] font-bold text-moss" onClick={copyAccountId}><Copy size={12} className="mr-1 inline" />Copy account ID</button>
          </div>
          <div className="border-t border-line pt-5 mt-5">
            <p className="mb-2 text-[10px] font-bold uppercase tracking-[.13em] text-[#9ba49e]">Conversation</p>
            <button className="settings-row" onClick={openRenameContact}><PencilLine size={15} /> Edit contact name <ChevronRight size={14} className="ml-auto" /></button>
            <button className="settings-row text-[#a15c52]" onClick={() => setModal("remove-contact")}><X size={15} /> Remove from this device <ChevronRight size={14} className="ml-auto" /></button>
          </div>
        </div>
      </aside>}
      </div>

      {notice && <div role="status" aria-live="polite" className="toast-message"><span><Check size={14} /></span>{notice}</div>}

      {modal && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setModal(null); }}>
        <section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="modal-title">
          <button className="modal-close focus-ring" aria-label="Close dialog" onClick={() => setModal(null)}><X size={17} /></button>
          {modal === "add-contact" ? <>
            <div className="modal-icon"><UsersRound size={19} /></div>
            <h2 id="modal-title" className="mt-4 font-display text-xl font-bold tracking-[-.04em]">Add a conversation</h2>
            <p className="mt-1.5 text-sm leading-6 text-[#77857c]">Enter their account UUID. Their username will be loaded from your chat server.</p>
            <form className="mt-6" onSubmit={addContact}>
              <label className="form-label" htmlFor="contact-id">Account UUID</label>
              <input id="contact-id" className="form-input font-mono" placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx" value={contactId} onChange={(event) => setContactId(event.target.value)} required autoCapitalize="off" autoCorrect="off" spellCheck="false" />
              <label className="form-label mt-4" htmlFor="contact-note">Relationship <span className="font-normal text-[#a0aaa3]">· optional</span></label>
              <input id="contact-note" className="form-input" placeholder="Friend, family, colleague…" value={contactNote} onChange={(event) => setContactNote(event.target.value)} />
              {contactError && <p className="form-error" role="alert">{contactError}</p>}
              <button className="modal-primary mt-6 w-full" type="submit" disabled={isAddingContact}>{isAddingContact ? "Looking up account…" : "Load conversation"} {!isAddingContact && <ArrowRight size={16} />}</button>
            </form>
          </> : modal === "rename-contact" ? <>
            <div className="modal-icon"><PencilLine size={19} /></div>
            <h2 id="modal-title" className="mt-4 font-display text-xl font-bold tracking-[-.04em]">Edit contact name</h2>
            <p className="mt-1.5 text-sm leading-6 text-[#77857c]">This display name is saved on this device only.</p>
            <form className="mt-6" onSubmit={renameContact}>
              <label className="form-label" htmlFor="rename-contact">Display name</label>
              <input id="rename-contact" autoFocus className="form-input" value={contactName} onChange={(event) => setContactName(event.target.value)} maxLength={60} required />
              {contactError && <p className="form-error" role="alert">{contactError}</p>}
              <div className="mt-6 flex gap-2"><button type="button" className="modal-secondary flex-1" onClick={() => setModal(null)}>Cancel</button><button className="modal-primary flex-1" type="submit">Save name <Check size={15} /></button></div>
            </form>
          </> : modal === "remove-contact" ? <>
            <div className="modal-icon modal-icon-warn"><X size={19} /></div>
            <h2 id="modal-title" className="mt-4 font-display text-xl font-bold tracking-[-.04em]">Remove this contact?</h2>
            <p className="mt-1.5 text-sm leading-6 text-[#77857c]">{activeConversation?.name} will be removed from this device. Messages remain on the server and can be loaded again by adding their UUID.</p>
            <div className="mt-6 flex gap-2"><button className="modal-secondary flex-1" onClick={() => setModal(null)}>Keep contact</button><button className="modal-danger flex-1" onClick={removeContact}>Remove contact</button></div>
          </> : <>
            <div className="profile-avatar mx-auto h-14 w-14 text-lg">{makeInitials(user.username || user.email || "U").slice(0, 1)}</div>
            <h2 id="modal-title" className="mt-4 text-center font-display text-xl font-bold tracking-[-.04em]">{user.username}</h2>
            <p className="mt-1 text-center text-sm text-[#87928b]">{user.email}</p>
            <div className="account-id-card mt-5 text-left"><p className="text-[10px] font-bold uppercase tracking-[.13em] text-[#9ba49e]">Your account UUID</p><p className="mt-2 break-all font-mono text-[10px] leading-5 text-[#536259]">{user.id}</p><button className="mt-2 text-[10px] font-bold text-moss" onClick={async () => { try { await navigator.clipboard.writeText(String(user.id)); setNotice("Your account UUID was copied"); } catch { setNotice(String(user.id)); } }}>Copy UUID</button></div>
            <button className="modal-secondary mt-4 w-full" onClick={logout}><LogOut size={15} /> Sign out</button>
          </>}
        </section>
      </div>}
    </div>
  );
}

export default App;
