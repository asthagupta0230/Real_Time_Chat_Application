import { ArrowLeft, Info, Phone, Video } from "lucide-react";
import Avatar from "./Avatar.jsx";
import { formatLastSeen } from "../shared/utils/dateUtils.js";

export default function ChatHeader({
  conversation,
  detailsOpen,
  isOnline,
  isTyping,
  onBack,
  onToggleDetails,
}) {
  const statusText = isTyping
    ? "Typing…"
    : isOnline
      ? "Online now"
      : conversation.lastSeen
        ? `Last seen ${formatLastSeen(conversation.lastSeen)}`
        : "Offline";

  return (
    <header className="chat-header flex h-[82px] shrink-0 items-center justify-between border-b border-line bg-white/90 px-7">
      <div className="flex min-w-0 items-center gap-3.5">
        <button className="mobile-back focus-ring" aria-label="Back to conversations" onClick={onBack}>
          <ArrowLeft size={18} />
        </button>
        <Avatar person={conversation} online={isOnline} size="md" />
        <div className="min-w-0">
          <h2 className="truncate font-display text-[15px] font-bold tracking-[-.025em]">
            {conversation.name}
          </h2>
          <p className={`chat-presence ${isOnline ? "chat-presence-online" : ""}`}>
            <span aria-hidden="true" />
            {statusText}
          </p>
        </div>
      </div>
      <div className="chat-header-actions flex items-center gap-1.5">
        <button
          type="button"
          className="focus-ring icon-button call-placeholder"
          aria-label="Audio calls are coming soon"
          title="Audio calls are coming soon"
          disabled
        >
          <Phone size={17} />
        </button>
        <button
          type="button"
          className="focus-ring icon-button call-placeholder"
          aria-label="Video calls are coming soon"
          title="Video calls are coming soon"
          disabled
        >
          <Video size={18} />
        </button>
        <button
          type="button"
          className={`focus-ring icon-button details-toggle ${detailsOpen ? "icon-button-selected" : ""}`}
          aria-label={detailsOpen ? "Close conversation details" : "Open conversation details"}
          aria-pressed={detailsOpen}
          onClick={onToggleDetails}
        >
          <Info size={17} />
          <span>Details</span>
        </button>
      </div>
    </header>
  );
}
