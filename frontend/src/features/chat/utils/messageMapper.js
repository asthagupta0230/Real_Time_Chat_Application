import { formatMessageTime } from "../../../shared/utils/dateUtils.js";

export function toUiMessage(message, currentUserId) {
  const sentByMe = String(message.sender_id) === String(currentUserId);
  const createdAt = message.created_at ? new Date(message.created_at) : new Date();
  return {
    id: message.id || `${message.sender_id}-${message.receiver_id}-${createdAt.getTime()}`,
    from: sentByMe ? "me" : "them",
    text: message.content,
    senderName: message.sender_username || message.sender?.username || "",
    createdAt: message.created_at || createdAt.toISOString(),
    time: formatMessageTime(createdAt),
    delivered: Boolean(message.is_delivered),
    read: Boolean(message.is_read),
    deliveredAt: message.delivered_at || null,
    readAt: message.read_at || null,
  };
}
