
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  username VARCHAR(60) NOT NULL,
  email VARCHAR(255) NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sender_id UUID NOT NULL REFERENCES users(id),
  receiver_id UUID NOT NULL REFERENCES users(id),
  content TEXT NOT NULL CHECK (char_length(content) BETWEEN 1 AND 5000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  is_delivered BOOLEAN NOT NULL DEFAULT FALSE,
  delivered_at TIMESTAMPTZ,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  read_at TIMESTAMPTZ
);

-- Safe, additive migrations for databases created by earlier versions.
ALTER TABLE messages ADD COLUMN IF NOT EXISTS delivered_at TIMESTAMPTZ;
ALTER TABLE messages ADD COLUMN IF NOT EXISTS is_read BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE messages ADD COLUMN IF NOT EXISTS read_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS messages_sender_receiver_created_idx
  ON messages (sender_id, receiver_id, created_at DESC, id);
CREATE INDEX IF NOT EXISTS messages_receiver_sender_created_idx
  ON messages (receiver_id, sender_id, created_at DESC, id);
CREATE INDEX IF NOT EXISTS messages_pending_delivery_idx
  ON messages (receiver_id, created_at) WHERE is_delivered = FALSE;
CREATE INDEX IF NOT EXISTS messages_unread_idx
  ON messages (receiver_id, sender_id, created_at) WHERE is_read = FALSE;
