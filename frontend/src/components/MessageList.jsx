import { useEffect } from "react";
import { MessageCircle } from "lucide-react";
import Avatar from "./Avatar.jsx";
import DateSeparator from "./chat/DateSeparator.jsx";
import TypingIndicator from "./chat/TypingIndicator.jsx";
import MessageBubble from "./MessageBubble.jsx";
import { isSameCalendarDay } from "../shared/utils/dateUtils.js";

const MIN_VISIBLE_MESSAGE_PX = 40;

export default function MessageList({
  chatScrollRef,
  conversation,
  historyError,
  historyHasMore,
  historyLoading,
  loadingOlder,
  messageEndRef,
  isConversationVisible,
  onMessagesRendered,
  onLoadOlder,
  onRetryHistory,
  typing,
}) {
  useEffect(() => {
    const element = chatScrollRef.current;
    if (!element) return undefined;

    const reportVisibleMessages = () => {
      if (historyLoading || historyError || !isConversationVisible || element.getClientRects().length === 0) {
        onMessagesRendered(conversation.id, []);
        return;
      }

      const viewport = element.getBoundingClientRect();
      const visibleIds = [...element.querySelectorAll("[data-message-id]")]
        .filter((messageElement) => {
          const bubble = messageElement.querySelector(".message-bubble");
          if (!bubble) return false;
          const rect = bubble.getBoundingClientRect();
          if (rect.width <= 0 || rect.height <= 0) return false;
          const visibleWidth = Math.max(0, Math.min(rect.right, viewport.right) - Math.max(rect.left, viewport.left));
          const visibleHeight = Math.max(0, Math.min(rect.bottom, viewport.bottom) - Math.max(rect.top, viewport.top));
          return visibleWidth >= Math.min(rect.width, MIN_VISIBLE_MESSAGE_PX)
            && visibleHeight >= Math.min(rect.height, MIN_VISIBLE_MESSAGE_PX);
        })
        .map((messageElement) => messageElement.dataset.messageId);
      onMessagesRendered(conversation.id, visibleIds);
    };

    const frame = window.requestAnimationFrame(reportVisibleMessages);
    element.addEventListener("scroll", reportVisibleMessages, { passive: true });
    window.addEventListener("resize", reportVisibleMessages);
    reportVisibleMessages();
    return () => {
      window.cancelAnimationFrame(frame);
      element.removeEventListener("scroll", reportVisibleMessages);
      window.removeEventListener("resize", reportVisibleMessages);
    };
  }, [chatScrollRef, conversation.id, conversation.messages, historyError, historyLoading, isConversationVisible, onMessagesRendered]);

  return (
    <div ref={chatScrollRef} className="chat-wallpaper soft-scroll flex-1 overflow-y-auto px-5 pb-6 pt-6 sm:px-8">
      <div className="mx-auto flex w-full max-w-[790px] flex-col gap-4 pt-6">
        {historyHasMore && !historyLoading && (
          <button className="load-older-button self-center" onClick={onLoadOlder} disabled={loadingOlder}>
            {loadingOlder ? "Loading older messages…" : "Load older messages"}
          </button>
        )}
        {historyLoading ? (
          <div className="list-loading chat-loading">
            <span className="auth-spinner" />
            Loading message history
          </div>
        ) : historyError ? (
          <div className="history-error" role="status">
            <p>Couldn’t load this conversation.</p>
            <span>{historyError}</span>
            <button onClick={onRetryHistory}>Try again</button>
          </div>
        ) : conversation.messages.length === 0 ? (
          <div className="first-message-note mx-auto mt-12 max-w-[360px] rounded-xl p-6 text-center">
            <div className="empty-main-icon mx-auto mb-4">
              <MessageCircle size={20} />
            </div>
            <p className="font-semibold text-ink">A new conversation</p>
            <p className="mt-2 text-sm leading-6 text-[#7e8a82]">
              There are no saved messages with {conversation.name} yet. Send a note to begin.
            </p>
          </div>
        ) : (
          conversation.messages.map((message, index) => {
            const previousMessage = conversation.messages[index - 1];
            const showDate = !previousMessage
              || !isSameCalendarDay(previousMessage.createdAt, message.createdAt);
            const showAvatar = message.from === "them"
              && (index === 0 || conversation.messages[index - 1].from !== "them");
            const grouped = Boolean(previousMessage && previousMessage.from === message.from);

            return (
              <div key={message.id} data-message-id={message.id}>
                {showDate && <DateSeparator date={message.createdAt} />}
                <MessageBubble
                  message={message}
                  grouped={grouped}
                  senderName={conversation.name}
                  avatar={showAvatar ? <Avatar person={conversation} size="xs" /> : null}
                />
              </div>
            );
          })
        )}
        {typing && (
          <div className="typing-line" aria-live="polite">
            <Avatar person={conversation} size="xs" />
            <TypingIndicator name={conversation.name} />
          </div>
        )}
        <div ref={messageEndRef} />
      </div>
    </div>
  );
}
