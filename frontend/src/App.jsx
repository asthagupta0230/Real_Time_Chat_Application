import { useEffect, useRef, useState } from "react";
import {
  ChevronRight,
  Check,
  Copy,
  MessageCircle,
  Pin,
  Moon,
  PencilLine,
  Plus,
  Sun,
  X,
} from "lucide-react";
import AuthScreen from "./components/AuthScreen.jsx";
import AppDialogs from "./components/AppDialogs.jsx";
import Avatar from "./components/Avatar.jsx";
import ChatHeader from "./components/ChatHeader.jsx";
import ConversationSidebar from "./components/ConversationSidebar.jsx";
import MessageComposer from "./components/MessageComposer.jsx";
import MessageList from "./components/MessageList.jsx";
import useAuthSession from "./features/auth/hooks/useAuthSession.js";
import useChatSocket from "./features/chat/hooks/useChatSocket.js";
import useConversations from "./features/conversations/hooks/useConversations.js";
import { makeInitials } from "./features/conversations/utils/conversationUtils.js";

function IconButton({ label, children, onClick, className = "" }) {
  return <button type="button" aria-label={label} title={label} onClick={onClick} className={`focus-ring icon-button ${className}`}>{children}</button>;
}

function App() {
  const {
    session,
    user,
    authStatus,
    authError,
    login,
    register,
    logout: logoutSession,
  } = useAuthSession();
  const userInitial = makeInitials(user?.username || user?.email || "U").slice(0, 1);
  const [theme, setTheme] = useState(() => localStorage.getItem("still.theme") === "midnight" ? "midnight" : "paper");
  const [notice, setNotice] = useState("");
  const {
    conversations,
    activeId,
    activeConversation,
    isLoadingContacts,
    onlineUsers,
    onlineCount,
    query,
    setQuery,
    filter,
    setFilter,
    visibleConversations,
    historyLoadingIds,
    historyErrors,
    historyHasMore,
    loadingOlder,
    contactName,
    setContactName,
    contactId,
    setContactId,
    contactNote,
    setContactNote,
    contactError,
    setContactError,
    isAddingContact,
    updateConversations,
    updateOnlineUsers,
    selectConversation: selectConversationState,
    addContact: addConversation,
    loadOlderHistory: loadOlderConversationHistory,
    retryHistory,
    renameActiveContact,
    removeActiveConversation,
    togglePinned: togglePinnedConversation,
  } = useConversations({ user, token: session?.token, authStatus });
  const [mobileChatOpen, setMobileChatOpen] = useState(false);
  const [isMobileViewport, setIsMobileViewport] = useState(() => window.matchMedia("(max-width: 760px)").matches);
  const isConversationVisible = Boolean(activeId && (!isMobileViewport || mobileChatOpen));
  const {
    socketStatus,
    typingUserId,
    sendMessage: sendSocketMessage,
    updateTyping,
    reportRenderedMessages,
  } = useChatSocket({
    user,
    token: session?.token,
    authStatus,
    activeId,
    conversations,
    isConversationVisible,
    updateConversations,
    updateOnlineUsers,
    onSessionExpired: () => setNotice("Your session expired. Sign in again to reconnect."),
  });
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [modal, setModal] = useState(null);
  const messageEndRef = useRef(null);
  const chatScrollRef = useRef(null);
  const preserveOlderScrollRef = useRef(null);
  const composerRef = useRef(null);

  useEffect(() => {
    const mediaQuery = window.matchMedia("(max-width: 760px)");
    const updateViewport = (event) => setIsMobileViewport(event.matches);
    setIsMobileViewport(mediaQuery.matches);
    mediaQuery.addEventListener("change", updateViewport);
    return () => mediaQuery.removeEventListener("change", updateViewport);
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("still.theme", theme);
  }, [theme]);

  useEffect(() => {
    if (authError) setNotice(authError);
  }, [authError]);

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

  const logout = () => {
    logoutSession();
    setModal(null);
    setNotice("");
  };

  const selectConversation = (id) => {
    selectConversationState(id);
    setMobileChatOpen(true);
    setDraft("");
  };

  const addContact = async (event) => {
    event.preventDefault();
    const result = await addConversation(() => {
      setMobileChatOpen(true);
      setModal(null);
    });
    if (result?.historyError) setNotice(result.historyError);
  };

  const loadOlderHistory = async () => {
    const error = await loadOlderConversationHistory(() => {
      const scroller = chatScrollRef.current;
      preserveOlderScrollRef.current = scroller
        ? { scrollHeight: scroller.scrollHeight, scrollTop: scroller.scrollTop }
        : null;
    });
    if (error) setNotice(error);
  };

  const sendMessage = async () => {
    const content = draft.trim();
    if (!content || !activeConversation || sending) return;
    if (content.length > 5000) return setNotice("Messages can contain up to 5,000 characters.");
    if (socketStatus !== "connected") return setNotice("Live chat is disconnected. Reconnect before sending.");

    setSending(true);
    const result = await sendSocketMessage(activeConversation.id, content);
    setSending(false);
    if (!result.ok) {
      if (result.reason === "timeout") return setNotice("The server didn’t confirm your message. Check the connection and try again.");
      if (result.reason === "disconnected") return setNotice("Live chat is disconnected. Reconnect before sending.");
      if (result.reason === "server") return setNotice(result.message || "Couldn’t send this message.");
      return;
    }
    setDraft("");
    if (composerRef.current) composerRef.current.style.height = "auto";
  };

  const handleDraftChange = (value) => {
    setDraft(value);
    if (activeConversation) updateTyping(activeConversation.id, value);
  };

  const togglePinned = () => {
    if (!activeConversation) return;
    const pinned = togglePinnedConversation(activeConversation.id);
    if (pinned !== null) setNotice(pinned ? "Conversation pinned" : "Conversation unpinned");
  };

  const openRenameContact = () => {
    if (!activeConversation) return;
    setContactName(activeConversation.name);
    setContactError("");
    setModal("rename-contact");
  };

  const renameContact = (event) => {
    event.preventDefault();
    if (!renameActiveContact()) return;
    setModal(null);
    setNotice("Contact name updated on this device");
  };

  const removeContact = () => {
    if (!removeActiveConversation()) return;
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
  if (authStatus !== "signed-in" || !user) return <AuthScreen onLogin={login} onRegister={register} />;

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
            <span className="profile-avatar">{userInitial}</span>
            <span>{user.username || "Account"}</span>
          </button>
        </div>
      </nav>

      <div className="app-workspace">
        <ConversationSidebar
          activeId={activeId}
          conversations={conversations}
          filter={filter}
          isLoadingContacts={isLoadingContacts}
          mobileChatOpen={mobileChatOpen}
          onlineCount={onlineCount}
          onlineUsers={onlineUsers}
          query={query}
          user={user}
          userInitial={userInitial}
          visibleConversations={visibleConversations}
          onAddContact={() => { setContactError(""); setModal("add-contact"); }}
          onClearSearch={() => setQuery("")}
          onFilterChange={setFilter}
          onOpenProfile={() => setModal("profile")}
          onQueryChange={setQuery}
          onSelectConversation={selectConversation}
          onShowAll={() => { setQuery(""); setFilter("all"); }}
        />

      {activeConversation ? <main className={`chat-main flex min-w-0 flex-1 flex-col ${mobileChatOpen ? "mobile-visible" : ""}`}>
        <ChatHeader
          conversation={activeConversation}
          detailsOpen={detailsOpen}
          isOnline={onlineUsers.has(activeConversation.id)}
          isTyping={typingUserId === activeConversation.id}
          onBack={() => setMobileChatOpen(false)}
          onToggleDetails={() => setDetailsOpen((open) => !open)}
        />

        <MessageList
          chatScrollRef={chatScrollRef}
          conversation={activeConversation}
          isConversationVisible={isConversationVisible}
          historyError={historyErrors[activeConversation.id]}
          historyHasMore={historyHasMore[activeConversation.id]}
          historyLoading={historyLoadingIds.has(activeConversation.id)}
          loadingOlder={loadingOlder}
          messageEndRef={messageEndRef}
          onMessagesRendered={reportRenderedMessages}
          onLoadOlder={loadOlderHistory}
          onRetryHistory={() => retryHistory(activeConversation.id)}
          typing={typingUserId === activeConversation.id}
        />
        <MessageComposer
          composerRef={composerRef}
          conversationName={activeConversation.name}
          draft={draft}
          sending={sending}
          socketStatus={socketStatus}
          onDraftChange={handleDraftChange}
          onSend={sendMessage}
        />
      </main> : <main className={`empty-main flex min-w-0 flex-1 items-center justify-center ${mobileChatOpen ? "mobile-visible" : ""}`}>
        <div className="empty-main-content text-center">
          <div className="empty-main-icon mx-auto"><MessageCircle size={22} /></div>
          <h2 className="mt-5 font-display text-xl font-bold">Your inbox is ready</h2>
          <p className="mx-auto mt-2 max-w-[300px] text-sm leading-6 text-[#87928b]">Choose a conversation or start a new one with a contact.</p>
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

      <AppDialogs
        modal={modal}
        activeConversation={activeConversation}
        user={user}
        userInitial={userInitial}
        contactId={contactId}
        contactNote={contactNote}
        contactError={contactError}
        isAddingContact={isAddingContact}
        contactName={contactName}
        onClose={() => setModal(null)}
        onContactIdChange={setContactId}
        onContactNoteChange={setContactNote}
        onAddContact={addContact}
        onContactNameChange={setContactName}
        onRenameContact={renameContact}
        onRemoveContact={removeContact}
        onCopyUserId={async () => {
          try {
            await navigator.clipboard.writeText(String(user.id));
            setNotice("Your account UUID was copied");
          } catch {
            setNotice(String(user.id));
          }
        }}
        onLogout={logout}
      />
    </div>
  );
}

export default App;
