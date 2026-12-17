import { mergeMessages } from "../../chat/utils/messageUtils.js";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const AVATAR_COLORS = ["avatar-peach", "avatar-blue", "avatar-lilac", "avatar-olive", "avatar-rose"];

export function makeInitials(name) {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase() || "?";
}

export function isValidContactId(id) {
  return UUID_PATTERN.test(id);
}

export function getContactColor(index) {
  return AVATAR_COLORS[index % AVATAR_COLORS.length];
}

export function getConversationPreview(messages) {
  const last = messages.at(-1);
  return last ? `${last.from === "me" ? "You: " : ""}${last.text}` : "No messages yet";
}

export function withMessages(contact, ...messageLists) {
  const messages = mergeMessages(...messageLists);
  const last = messages.at(-1);
  return {
    ...contact,
    messages,
    preview: getConversationPreview(messages),
    lastActivity: last?.createdAt || contact.addedAt,
    time: last?.time || "New",
  };
}

export function applySenderName(contact, messages) {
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

export function normalizeContact(contact, index = 0) {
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
    color: contact.color || getContactColor(index),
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
