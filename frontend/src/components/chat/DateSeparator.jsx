export default function DateSeparator({ date }) {
  const messageDate = new Date(date);
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);

  let label;
  if (messageDate.toDateString() === today.toDateString()) {
    label = "Today";
  } else if (messageDate.toDateString() === yesterday.toDateString()) {
    label = "Yesterday";
  } else {
    label = messageDate.toLocaleDateString([], {
      weekday: "short",
      month: "short",
      day: "numeric",
      year: messageDate.getFullYear() === today.getFullYear() ? undefined : "numeric",
    });
  }

  return (
    <div className="date-divider" aria-label={label}>
      <span />
      <p>{label}</p>
      <span />
    </div>
  );
}
