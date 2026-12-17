import { getDateSeparatorLabel } from "../../shared/utils/dateUtils.js";

export default function DateSeparator({ date }) {
  const messageDate = new Date(date);
  const label = getDateSeparatorLabel(date);

  return (
    <div className="date-divider" aria-label={label}>
      <span />
      <time dateTime={messageDate.toISOString()}>{label}</time>
      <span />
    </div>
  );
}
