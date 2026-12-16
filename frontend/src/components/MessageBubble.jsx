import MessageStatus from "./MessageStatus.jsx";

export default function MessageBubble({ message, avatar, grouped = false, senderName = "" }) {
  return (
    <div className={`message-line ${grouped ? "message-grouped" : ""} flex items-end gap-2.5 ${message.from === "me" ? "justify-end" : "justify-start"}`}>
      {message.from === "them" && (avatar || <span className="w-7 shrink-0" />)}
      <div className={`flex max-w-[min(76%,570px)] flex-col ${message.from === "me" ? "items-end" : "items-start"}`}>
        {message.from === "them" && !grouped && senderName && (
          <span className="message-sender-name">{senderName}</span>
        )}
        <div className={`message-bubble px-4 py-3 text-[13px] leading-[1.65] ${message.from === "me" ? "message-out bg-moss text-white" : "message-in bg-white text-[#35423b]"}`}>{message.text}</div>
        <span className="mt-1.5 flex items-center gap-1 px-1 text-[10px] text-[#99a39c]">
          {message.time}<MessageStatus message={message} />
        </span>
      </div>
    </div>
  );
}
