const pool = require("../config/db");

const MESSAGE_SELECT = `messages.id, messages.sender_id, messages.receiver_id,
  messages.content, messages.created_at, messages.is_delivered, messages.delivered_at,
  messages.is_read, messages.read_at, sender.username AS sender_username`;

const saveMessage = async (senderId, receiverId, content) => {
  const result = await pool.query(
    `INSERT INTO messages (sender_id, receiver_id, content)
     VALUES ($1, $2, $3)
     RETURNING id, sender_id, receiver_id, content, created_at,
               is_delivered, delivered_at, is_read, read_at`,
    [senderId, receiverId, content],
  );
  const message = result.rows[0];
  const sender = await pool.query("SELECT username FROM users WHERE id = $1", [senderId]);
  return { ...message, sender_username: sender.rows[0]?.username || "" };
};

const getMessages = async (req, res) => {
  try {
    const { userId } = req.params;
    const currentUserId = req.user.userId;
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId || "")) {
      return res.status(400).json({ success: false, message: "Invalid user ID" });
    }
    const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 50, 1), 100);
    const before = req.query.before;
    const beforeId = req.query.beforeId;
    const params = [currentUserId, userId];
    let cursorClause = "";
    if (before) {
      const cursor = new Date(before);
      if (Number.isNaN(cursor.getTime())) return res.status(400).json({ success: false, message: "Invalid before cursor" });
      params.push(cursor.toISOString());
      if (beforeId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(beforeId)) {
        params.push(beforeId);
        cursorClause = `AND (messages.created_at, messages.id) < ($3::timestamptz, $4::uuid)`;
      } else {
        cursorClause = `AND messages.created_at < $3`;
      }
    }
    params.push(limit);
    const limitParam = `$${params.length}`;
    const result = await pool.query(
      `SELECT ${MESSAGE_SELECT}
       FROM messages
       JOIN users AS sender ON sender.id = messages.sender_id
       WHERE ((messages.sender_id = $1 AND messages.receiver_id = $2)
          OR (messages.sender_id = $2 AND messages.receiver_id = $1))
       ${cursorClause}
       ORDER BY messages.created_at DESC, messages.id DESC
       LIMIT ${limitParam}`,
      params,
    );
    const messages = result.rows.reverse();
    res.status(200).json({ success: true, count: messages.length, messages, hasMore: messages.length === limit });
  } catch (error) {
    console.error("Get messages error:", error);
    res.status(500).json({ success: false, message: "Failed to fetch messages" });
  }
};

const getUndeliveredMessages = async (userId) => {
  const result = await pool.query(
    `SELECT ${MESSAGE_SELECT}
     FROM messages JOIN users AS sender ON sender.id = messages.sender_id
     WHERE messages.receiver_id = $1 AND messages.is_delivered = FALSE
     ORDER BY messages.created_at ASC`, [userId]);
  return result.rows;
};

const markMessagesDelivered = async (messageIds, receiverId) => {
  if (!messageIds?.length) return [];
  const result = await pool.query(
    `UPDATE messages SET is_delivered = TRUE, delivered_at = COALESCE(delivered_at, NOW())
     WHERE id = ANY($1::uuid[]) AND receiver_id = $2 AND is_delivered = FALSE
     RETURNING id, sender_id, receiver_id, is_delivered, delivered_at, is_read, read_at`,
    [messageIds, receiverId]);
  return result.rows;
};

const markConversationRead = async (senderId, receiverId) => {
  const result = await pool.query(
    `UPDATE messages SET is_delivered = TRUE, delivered_at = COALESCE(delivered_at, NOW()),
       is_read = TRUE, read_at = COALESCE(read_at, NOW())
     WHERE sender_id = $1 AND receiver_id = $2 AND is_read = FALSE
     RETURNING id, sender_id, receiver_id, is_delivered, delivered_at, is_read, read_at`,
    [senderId, receiverId]);
  return result.rows;
};

const markMessagesRead = async (messageIds, receiverId) => {
  if (!messageIds?.length) return [];
  const result = await pool.query(
    `UPDATE messages SET is_delivered = TRUE, delivered_at = COALESCE(delivered_at, NOW()),
       is_read = TRUE, read_at = COALESCE(read_at, NOW())
     WHERE id = ANY($1::uuid[]) AND receiver_id = $2 AND is_read = FALSE
     RETURNING id, sender_id, receiver_id, is_delivered, delivered_at, is_read, read_at`,
    [messageIds, receiverId]);
  return result.rows;
};

module.exports = { saveMessage, getMessages, getUndeliveredMessages, markMessagesDelivered, markMessagesRead, markConversationRead };
