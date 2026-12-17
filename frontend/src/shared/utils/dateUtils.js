export function formatMessageTime(date) {
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export function formatLastSeen(date) {
  return new Date(date).toLocaleString();
}

export function getDateSeparatorLabel(date, today = new Date()) {
  const messageDate = new Date(date);
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);

  if (messageDate.toDateString() === today.toDateString()) return "Today";
  if (messageDate.toDateString() === yesterday.toDateString()) return "Yesterday";

  return messageDate.toLocaleDateString([], {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: messageDate.getFullYear() === today.getFullYear() ? undefined : "numeric",
  });
}

export function isSameCalendarDay(firstDate, secondDate) {
  return new Date(firstDate).toDateString() === new Date(secondDate).toDateString();
}
