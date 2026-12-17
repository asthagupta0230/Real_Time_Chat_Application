export default function Avatar({ person, size = "md", online = false }) {
  const status = online ? ", online" : ", offline";

  return (
    <div
      role="img"
      aria-label={`${person.name}${status}`}
      className={`avatar ${person.color || "avatar-olive"} avatar-${size} relative shrink-0`}
    >
      <span>{person.initials}</span>
      {online && <i className="online-dot" aria-hidden="true" />}
    </div>
  );
}
