import { MessageCircle, Plus, Search, UsersRound, X } from "lucide-react";
import Avatar from "./Avatar.jsx";

export default function ConversationSidebar({
  activeId,
  conversations,
  filter,
  isLoadingContacts,
  mobileChatOpen,
  onlineCount,
  onlineUsers,
  query,
  user,
  userInitial,
  visibleConversations,
  onAddContact,
  onClearSearch,
  onFilterChange,
  onOpenProfile,
  onQueryChange,
  onSelectConversation,
  onShowAll,
}) {
  return (
    <aside
      className={`conversation-sidebar flex w-[326px] shrink-0 flex-col border-r border-line bg-white ${mobileChatOpen ? "mobile-hidden" : ""}`}
      aria-label="Conversations"
    >
      <div className="sidebar-heading flex items-center justify-between px-6 pb-5 pt-7">
        <div>
          <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[.19em] text-moss">
            <span className="status-spark" />
            Your messages
          </div>
          <h1 className="mt-2 font-display text-[25px] font-bold tracking-[-.04em]">Inbox</h1>
        </div>
        <button
          className="focus-ring add-chat-button"
          aria-label="Start a new conversation"
          title="New conversation"
          onClick={onAddContact}
        >
          <Plus size={17} />
          <span>New</span>
        </button>
      </div>

      <div className="sidebar-controls px-5">
        <label className="search-field flex items-center gap-2.5 rounded-xl px-3.5">
          <Search size={16} className="shrink-0 text-[#8c9790]" aria-hidden="true" />
          <input
            aria-label="Search conversations"
            placeholder="Search conversations"
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
          />
          {query && (
            <button
              type="button"
              className="focus-ring clear-search"
              aria-label="Clear search"
              onClick={onClearSearch}
            >
              <X size={14} />
            </button>
          )}
        </label>
        <div className="sidebar-filters mt-4 flex items-center gap-2">
          <button
            className={`filter-chip focus-ring ${filter === "all" ? "filter-chip-active" : ""}`}
            aria-pressed={filter === "all"}
            onClick={() => onFilterChange("all")}
          >
            All <span>{conversations.length}</span>
          </button>
          <button
            className={`filter-chip focus-ring ${filter === "online" ? "filter-chip-active" : ""}`}
            aria-pressed={filter === "online"}
            onClick={() => onFilterChange("online")}
          >
            Online <span>{onlineCount}</span>
          </button>
        </div>
      </div>

      <div className="soft-scroll mt-5 flex-1 overflow-y-auto px-3 pb-3">
        <div className="conversation-section-label">
          <span className="conversation-section-title">Direct messages</span>
          <span>{conversations.length}</span>
        </div>
        {isLoadingContacts ? (
          <div className="list-loading">
            <span className="auth-spinner" />
            Loading conversations
          </div>
        ) : visibleConversations.length === 0 ? (
          <div className="empty-search px-5 py-12 text-center">
            <div className="empty-search-icon mx-auto mb-3">
              {filter === "online" ? <UsersRound size={17} /> : <MessageCircle size={17} />}
            </div>
            <p className="font-semibold text-ink">
              {conversations.length ? "No conversations found" : "Start a conversation"}
            </p>
            <p className="mt-1 text-xs leading-5 text-[#849089]">
              {conversations.length
                ? "Try another name, or show all conversations."
                : "Add a contact to get started."}
            </p>
            {conversations.length ? (
              <button className="mt-4 text-xs font-bold text-moss" onClick={onShowAll}>
                Show all conversations
              </button>
            ) : (
              <button className="empty-add-button mt-4" onClick={onAddContact}>
                <Plus size={14} /> Add a contact
              </button>
            )}
          </div>
        ) : (
          visibleConversations.map((conversation) => {
            const isOnline = onlineUsers.has(conversation.id);
            return (
              <button
                key={conversation.id}
                onClick={() => onSelectConversation(conversation.id)}
                className={`focus-ring conversation-row flex w-full items-center gap-3 rounded-2xl px-3 py-3 text-left ${activeId === conversation.id ? "conversation-row-active" : ""}`}
                aria-current={activeId === conversation.id ? "page" : undefined}
              >
                <Avatar person={conversation} online={isOnline} size="lg" />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center justify-between gap-2">
                    <span className="truncate text-[13px] font-bold tracking-[-.01em]">
                      {conversation.name}
                    </span>
                    <span className="shrink-0 text-[10px] text-[#9ba49d]">{conversation.time}</span>
                  </span>
                  <span className="mt-1 flex items-center justify-between gap-2">
                    <span className="truncate text-xs text-[#89928c]">{conversation.preview}</span>
                    {conversation.unreadCount > 0 ? (
                      <span
                        className="unread-badge"
                        aria-label={`${conversation.unreadCount} unread messages`}
                      >
                        {conversation.unreadCount > 99 ? "99+" : conversation.unreadCount}
                      </span>
                    ) : (
                      conversation.pinned && <span className="pin-dot" aria-label="Pinned" />
                    )}
                  </span>
                </span>
              </button>
            );
          })
        )}
      </div>

      <button
        className="sidebar-profile focus-ring"
        aria-label={`Open account for ${user.username || "your account"}`}
        onClick={onOpenProfile}
      >
        <span className="profile-avatar">{userInitial}</span>
        <span className="sidebar-profile-copy">
          <strong>{user.username || "Your account"}</strong>
          <span>{user.email}</span>
        </span>
        <span className="sidebar-profile-action">Account</span>
      </button>
    </aside>
  );
}
