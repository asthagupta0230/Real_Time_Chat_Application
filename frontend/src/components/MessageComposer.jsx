import { Send } from "lucide-react";

export default function MessageComposer({
  composerRef,
  conversationName,
  draft,
  sending,
  socketStatus,
  onDraftChange,
  onSend,
}) {
  const isConnected = socketStatus === "connected";

  return (
    <div className="composer-wrap shrink-0 px-4 pb-5 pt-2 sm:px-8">
      <div className="mx-auto max-w-[790px]">
        <div className="composer flex items-end gap-2 rounded-2xl bg-white px-2.5 py-2.5">
          <textarea
            ref={composerRef}
            rows={1}
            maxLength={5000}
            aria-label={`Message ${conversationName}`}
            placeholder={isConnected ? "Write a message…" : "Waiting for live connection…"}
            value={draft}
            onChange={(event) => onDraftChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                onSend();
              }
            }}
            onInput={(event) => {
              event.currentTarget.style.height = "auto";
              event.currentTarget.style.height = `${Math.min(event.currentTarget.scrollHeight, 112)}px`;
            }}
            disabled={!isConnected || sending}
          />
          <button
            type="button"
            className={`send-button focus-ring ${draft.trim() && isConnected ? "send-button-ready" : ""}`}
            aria-label="Send message"
            onClick={onSend}
            disabled={!draft.trim() || !isConnected || sending}
          >
            {sending ? <span className="send-spinner" /> : <Send size={16} fill="currentColor" />}
          </button>
        </div>
        <p className="composer-hint mt-2 text-center text-[10px] text-[#9ca59f]">
          Enter to send <span className="mx-1.5">·</span> Shift + Enter for a new line
        </p>
      </div>
    </div>
  );
}
