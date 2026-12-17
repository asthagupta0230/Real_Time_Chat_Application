import { Check, CheckCheck } from "lucide-react";

export default function MessageStatus({ message }) {
  if (message.from !== "me") return null;
  if (message.read) return <CheckCheck size={13} className="text-sky-500" aria-label="Read" title="Read" />;
  if (message.delivered) return <CheckCheck size={13} className="text-slate-400" aria-label="Delivered" title="Delivered" />;
  return <Check size={12} aria-label="Sent" title="Sent" />;
}
