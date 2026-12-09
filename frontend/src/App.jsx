import { useEffect, useMemo, useRef, useState } from "react";
import { io } from "socket.io-client";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCheck,
  ChevronRight,
  CircleHelp,
  Copy,
  Info,
  LogOut,
  MessageCircle,
  PencilLine,
  Plus,
  Search,
  Send,
  Settings2,
  Sparkles,
  UserRoundPlus,
  UsersRound,
  X,
} from "lucide-react";
import AuthScreen from "./components/AuthScreen.jsx";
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
    preview: last?.text || "No messages yet",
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
  const [detailsOpen, setDetailsOpen] = useState(true);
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
  const socketRef = useRef(null);
  const messageEndRef = useRef(null);
  const composerRef = useRef(null);
  const typingTimerRef = useRef(null);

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
          .then((response) => ({ messages: (response.messages || []).map((item) => toUiMessage(item, currentUserId)) }))
          .catch((error) => ({ messages: null, error: error.message })),
        contact.nameSource === "auto"
          ? api.user(session.token, contact.id).then((response) => response.user).catch(() => null)
          : Promise.resolve(null),
      ]);
      const nameFromMessage = history.messages?.find((message) => message.from === "them" && message.senderName)?.senderName;
      const serverName = profile?.username || nameFromMessage;
      return {
        contactId: contact.id,
        name: contact.nameSource === "auto" ? serverName : null,
        messages: history.messages,
        error: history.error,
      };
    })).then((results) => {
      if (cancelled) return;
      setConversations((current) => initialContacts.map((contact) => {
        const result = results.find((item) => item.contactId === contact.id);
        const resolvedContact = result?.name
          ? { ...contact, name: result.name, initials: makeInitials(result.name), nameSource: "server", role: contact.role === "Added from an incoming message" ? "Contact" : contact.role }
          : contact;
        const liveMessages = current.find((item) => item.id === contact.id)?.messages || [];
        if (!result || result.messages === null) return withMessages(resolvedContact, liveMessages);
        return withMessages(resolvedContact, [...result.messages, ...liveMessages]);
      }));
      setHistoryErrors(Object.fromEntries(results.filter((item) => item.error).map((item) => [item.contactId, item.error])));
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
    });
    socket.on("disconnect", () => setSocketStatus("offline"));
    socket.on("connect_error", (error) => {
      setSocketStatus("error");
      if (/auth|token|expired/i.test(error.message || "")) setNotice("Your session expired. Sign in again to reconnect.");
    });
    socket.on("user_online", ({ userId }) => {
      if (userId) setOnlineUsers((current) => new Set([...current, String(userId)]));
    });
    socket.on("user_offline", ({ userId }) => {
      if (userId) setOnlineUsers((current) => {
        const next = new Set(current);
        next.delete(String(userId));
        return next;
      });
    });
    socket.on("typing", ({ userId }) => setTypingUserId(String(userId || "")));
    socket.on("stop_typing", ({ userId }) => setTypingUserId((current) => current === String(userId || "") ? "" : current));
    socket.on("receive_message", (record) => {
      if (!record?.sender_id || !record?.receiver_id) return;
      const senderId = String(record.sender_id);
      const receiverId = String(record.receiver_id);
      const otherId = senderId === String(user.id) ? receiverId : senderId;
      const message = toUiMessage(record, user.id);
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
        const nextContact = withMessages(contact, [...contact.messages, message]);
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
    messageEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [activeId, activeConversation?.messages.length]);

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

  const retryHistory = async (conversationId) => {
    setHistoryErrors((current) => { const next = { ...current }; delete next[conversationId]; return next; });
    setHistoryLoadingIds((current) => new Set([...current, conversationId]));
    try {
      const response = await api.messages(session.token, conversationId);
      const messages = (response.messages || []).map((message) => toUiMessage(message, user.id));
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
    <div className="app-shell flex text-ink">
      <nav className="nav-rail flex w-[76px] shrink-0 flex-col items-center py-6" aria-label="Main navigation">
        <button className="brand-mark focus-ring" aria-label="Still home" onClick={() => setMobileChatOpen(false)}>
          <MessageCircle size={22} strokeWidth={2.3} /><span className="brand-spark"><Sparkles size={10} fill="currentColor" /></span>
        </button>
        <div className="mt-12 flex w-full flex-col items-center gap-3">
          <button className="rail-link rail-link-active focus-ring" aria-label="Messages" title="Messages"><MessageCircle size={19} /></button>
          <button className="rail-link focus-ring" aria-label="Add contact" title="Add contact" onClick={() => { setContactError(""); setModal("add-contact"); }}><UserRoundPlus size={19} /></button>
        </div>
        <div className="mt-auto flex flex-col items-center gap-4">
          <button className="rail-link focus-ring" aria-label="Help" title="Help" onClick={() => setModal("help")}><CircleHelp size={19} /></button>
          <button className="rail-link focus-ring" aria-label="Settings" title="Settings" onClick={() => setModal("settings")}><Settings2 size={19} /></button>
          <button className="profile-avatar focus-ring" aria-label="Your account" title="Your account" onClick={() => setModal("profile")}>{makeInitials(user.username || user.email || "U").slice(0, 1)}</button>
        </div>
      </nav>

      <aside className={`conversation-sidebar flex w-[326px] shrink-0 flex-col border-r border-line bg-white ${mobileChatOpen ? "mobile-hidden" : ""}`} aria-label="Conversations">
        <div className="sidebar-heading flex items-center justify-between px-6 pb-5 pt-7">
          <div>
            <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[.19em] text-moss"><span className="status-spark" /> Your space</div>
            <h1 className="mt-2 font-display text-[25px] font-bold tracking-[-.04em]">Messages</h1>
          </div>
          <button className="focus-ring add-chat-button" aria-label="Add a conversation" title="Add contact" onClick={() => { setContactError(""); setModal("add-contact"); }}><Plus size={19} /></button>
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
            <button className="focus-ring filter-menu ml-auto" aria-label="Conversation settings" onClick={() => setModal("settings")}><Settings2 size={15} /></button>
          </div>
        </div>

        <div className="soft-scroll mt-5 flex-1 overflow-y-auto px-3 pb-3">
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
                  {conversation.pinned && <span className="pin-dot" aria-label="Pinned" />}
                </span>
              </span>
            </button>;
          })}
        </div>

        <div className="sidebar-footer mx-4 mb-4 rounded-2xl p-3.5">
          <div className="flex items-start gap-3">
            <span className="privacy-icon"><UsersRound size={15} /></span>
            <div className="min-w-0">
              <p className="text-xs font-bold">Add someone by account ID</p>
              <p className="mt-1 text-[11px] leading-[1.55] text-[#77857c]">Add someone’s account UUID and their username will load from your chat server.</p>
              <button className="mt-2 text-[11px] font-bold text-moss" onClick={() => { setContactError(""); setModal("add-contact"); }}>Add a contact <ChevronRight size={12} className="ml-0.5 inline" /></button>
            </div>
          </div>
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
                <span className={`socket-pill hidden sm:inline-flex ${socketStatus === "connected" ? "socket-pill-on" : ""}`}><i />{socketStatus === "connected" ? "live" : socketStatus === "connecting" ? "connecting" : "offline"}</span>
              </div>
              <p className="mt-0.5 truncate text-[11px] text-[#828e86]">{typingUserId === activeConversation.id ? "Typing…" : onlineUsers.has(activeConversation.id) ? "Online now" : "Account · " + activeConversation.id.slice(0, 8)}</p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <IconButton label="Conversation details" onClick={() => setDetailsOpen((open) => !open)} className={detailsOpen ? "icon-button-selected" : ""}><Info size={18} /></IconButton>
            <IconButton label={activeConversation.pinned ? "Unpin conversation" : "Pin conversation"} onClick={togglePinned}><Sparkles size={18} /></IconButton>
          </div>
        </header>

            <div className="chat-wallpaper soft-scroll flex-1 overflow-y-auto px-5 pb-6 pt-6 sm:px-8">
          <div className="date-divider"><span /><p>Conversation history</p><span /></div>
          <div className="mx-auto flex w-full max-w-[790px] flex-col gap-4 pt-6">
            {historyLoadingIds.has(activeConversation.id) ? <div className="list-loading chat-loading"><span className="auth-spinner" />Loading message history</div> : historyErrors[activeConversation.id] ? <div className="history-error" role="status"><p>Couldn’t load this conversation.</p><span>{historyErrors[activeConversation.id]}</span><button onClick={() => retryHistory(activeConversation.id)}>Try again</button></div> : activeConversation.messages.length === 0 ? (
              <div className="first-message-note mx-auto mt-12 max-w-[320px] rounded-2xl p-5 text-center">
                <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-[#e4efe7] text-moss"><MessageCircle size={18} /></div>
                <p className="font-display text-sm font-bold">A new conversation</p>
                <p className="mt-1.5 text-xs leading-5 text-[#7e8a82]">There are no saved messages with {activeConversation.name} yet. Send a note to begin.</p>
              </div>
            ) : activeConversation.messages.map((message, index) => {
              const showAvatar = message.from === "them" && (index === 0 || activeConversation.messages[index - 1].from !== "them");
              return <div key={message.id} className={`message-line flex items-end gap-2.5 ${message.from === "me" ? "justify-end" : "justify-start"}`}>
                {message.from === "them" && (showAvatar ? <Avatar person={activeConversation} size="xs" /> : <span className="w-7 shrink-0" />)}
                <div className={`flex max-w-[min(76%,570px)] flex-col ${message.from === "me" ? "items-end" : "items-start"}`}>
                  <div className={`message-bubble px-4 py-3 text-[13px] leading-[1.65] ${message.from === "me" ? "message-out bg-moss text-white" : "message-in bg-white text-[#35423b]"}`}>{message.text}</div>
                  <span className="mt-1.5 flex items-center gap-1 px-1 text-[10px] text-[#99a39c]">{message.time}{message.from === "me" && (message.delivered ? <CheckCheck size={12} className="text-moss" aria-label="Delivered" /> : <Check size={12} aria-label="Sent" />)}</span>
                </div>
              </div>;
            })}
            <div ref={messageEndRef} />
          </div>
        </div>

        <div className="composer-wrap shrink-0 px-4 pb-5 pt-2 sm:px-8">
          <div className="mx-auto max-w-[790px]">
            <div className="composer flex items-end gap-2 rounded-2xl bg-white px-2.5 py-2.5">
              <textarea ref={composerRef} rows={1} maxLength={5000} aria-label={`Message ${activeConversation.name}`} placeholder={socketStatus === "connected" ? "Write a message…" : "Waiting for live connection…"} value={draft} onChange={(event) => handleDraftChange(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); sendMessage(); } }} onInput={(event) => { event.currentTarget.style.height = "auto"; event.currentTarget.style.height = `${Math.min(event.currentTarget.scrollHeight, 112)}px`; }} disabled={socketStatus !== "connected" || sending} />
              <button className={`send-button focus-ring ${draft.trim() && socketStatus === "connected" ? "send-button-ready" : ""}`} aria-label="Send message" onClick={sendMessage} disabled={!draft.trim() || socketStatus !== "connected" || sending}>{sending ? <span className="send-spinner" /> : <Send size={16} fill="currentColor" />}</button>
            </div>
            <p className="mt-2 text-center text-[10px] text-[#9ca59f]">Messages are saved by the chat server <span className="mx-1.5">·</span> Up to 5,000 characters</p>
          </div>
        </div>
      </main> : <main className={`empty-main flex min-w-0 flex-1 items-center justify-center ${mobileChatOpen ? "mobile-visible" : ""}`}>
        <div className="empty-main-content text-center">
          <div className="empty-main-icon mx-auto"><MessageCircle size={22} /></div>
          <h2 className="mt-5 font-display text-xl font-bold">Your space to talk</h2>
          <p className="mx-auto mt-2 max-w-[280px] text-sm leading-6 text-[#87928b]">Add someone using their account UUID to load your message history and start a chat.</p>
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
              <button className="detail-action focus-ring" onClick={togglePinned}><Sparkles size={15} />{activeConversation.pinned ? "Pinned" : "Pin"}</button>
              <button className="detail-action focus-ring" onClick={copyAccountId}><Copy size={14} />Copy ID</button>
            </div>
          </div>
          <div className="account-id-card mt-5">
            <p className="text-[10px] font-bold uppercase tracking-[.13em] text-[#9ba49e]">Account UUID</p>
            <p className="mt-2 break-all font-mono text-[10px] leading-5 text-[#536259]">{activeConversation.id}</p>
            <button className="mt-2 text-[10px] font-bold text-moss" onClick={copyAccountId}>Copy account ID</button>
          </div>
          <div className="border-t border-line pt-5 mt-5">
            <p className="mb-2 text-[10px] font-bold uppercase tracking-[.13em] text-[#9ba49e]">Conversation</p>
            <div className="conversation-stat"><MessageCircle size={15} /> Messages loaded <span>{activeConversation.messages.length}</span></div>
            <button className="settings-row" onClick={openRenameContact}><PencilLine size={15} /> Edit contact name <ChevronRight size={14} className="ml-auto" /></button>
            <button className="settings-row" onClick={togglePinned}><Sparkles size={15} /> {activeConversation.pinned ? "Unpin conversation" : "Pin conversation"} <ChevronRight size={14} className="ml-auto" /></button>
            <button className="settings-row text-[#a15c52]" onClick={() => setModal("remove-contact")}><X size={15} /> Remove from this device <ChevronRight size={14} className="ml-auto" /></button>
          </div>
          <div className="api-status-card mt-5"><span className={`api-status-dot ${socketStatus === "connected" ? "api-status-online" : ""}`} /><div><p className="text-[11px] font-bold">{socketStatus === "connected" ? "Live connection" : socketStatus === "connecting" ? "Connecting" : "Live connection offline"}</p><p className="mt-1 text-[10px] leading-4 text-[#8a968e]">{socketStatus === "connected" ? "Messages send through your chat server." : "Check that your chat server is available."}</p></div></div>
        </div>
      </aside>}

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
          </> : modal === "settings" ? <>
            <div className="modal-icon"><Settings2 size={19} /></div>
            <h2 id="modal-title" className="mt-4 font-display text-xl font-bold tracking-[-.04em]">Connection settings</h2>
            <p className="mt-1.5 text-sm leading-6 text-[#77857c]">The frontend uses your existing chat API and live socket server.</p>
            <div className="settings-info mt-6"><p>API address</p><span>{API_URL}</span></div>
            <div className="settings-info mt-3"><p>Live connection</p><span>{socketStatus === "connected" ? "Connected" : socketStatus === "connecting" ? "Connecting" : "Offline"}</span></div>
            <button className="modal-primary mt-6 w-full" onClick={() => setModal(null)}>Done <Check size={16} /></button>
          </> : modal === "remove-contact" ? <>
            <div className="modal-icon modal-icon-warn"><X size={19} /></div>
            <h2 id="modal-title" className="mt-4 font-display text-xl font-bold tracking-[-.04em]">Remove this contact?</h2>
            <p className="mt-1.5 text-sm leading-6 text-[#77857c]">{activeConversation?.name} will be removed from this device. Messages remain on the server and can be loaded again by adding their UUID.</p>
            <div className="mt-6 flex gap-2"><button className="modal-secondary flex-1" onClick={() => setModal(null)}>Keep contact</button><button className="modal-danger flex-1" onClick={removeContact}>Remove contact</button></div>
          </> : modal === "help" ? <>
            <div className="modal-icon"><CircleHelp size={19} /></div>
            <h2 id="modal-title" className="mt-4 font-display text-xl font-bold tracking-[-.04em]">Getting started</h2>
            <p className="mt-2 text-sm leading-6 text-[#77857c]">Create an account or sign in, then add a contact using their account UUID. You can find your own UUID in your account panel and share it with someone so they can add you.</p>
            <button className="modal-primary mt-6 w-full" onClick={() => setModal(null)}>Got it <Check size={16} /></button>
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
