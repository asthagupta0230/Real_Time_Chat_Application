export function sortMessages(messages) {
  const byId = new Map();
  for (const message of messages) byId.set(String(message.id), message);
  return [...byId.values()].sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
}

export function mergeMessages(...messageLists) {
  return sortMessages(messageLists.flat());
}
