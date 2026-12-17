export default function TypingIndicator({ name }) {
  return (
    <div className="typing-indicator" role="status" aria-label={`${name} is typing`}>
      <span aria-hidden="true" />
      <span aria-hidden="true" />
      <span aria-hidden="true" />
    </div>
  );
}
