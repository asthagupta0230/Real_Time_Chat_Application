export default function TypingIndicator({ name }) {
  return (
    <div className="typing-indicator" role="status" aria-label={`${name} is typing`}>
      <span />
      <span />
      <span />
    </div>
  );
}
