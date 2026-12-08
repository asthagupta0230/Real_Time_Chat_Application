const pool = require("../config/db");

// --------------------
// SAVE MESSAGE
// --------------------

const saveMessage = async (senderId, receiverId, content) => {
  const result = await pool.query(
    `INSERT INTO messages (sender_id, receiver_id, content)
     VALUES ($1, $2, $3)
     RETURNING id, sender_id, receiver_id, content, created_at, is_delivered`,
    [senderId, receiverId, content],
  );

  return result.rows[0];
};

// --------------------
// GET UNDELIVERED MESSAGES
// --------------------

const getUndeliveredMessages = async (userId) => {
  const result = await pool.query(
    `SELECT id, sender_id, receiver_id, content, created_at
     FROM messages
     WHERE receiver_id = $1
     AND is_delivered = false
     ORDER BY created_at ASC`,
    [userId],
  );

  return result.rows;
};

// --------------------
// MARK MESSAGES AS DELIVERED
// --------------------

const markMessagesDelivered = async (messageIds) => {
  if (!messageIds.length) return;

  await pool.query(
    `UPDATE messages
     SET is_delivered = true
     WHERE id = ANY($1::uuid[])`,
    [messageIds],
  );
};

// --------------------
// EXPORT FUNCTIONS
// --------------------

module.exports = {
  saveMessage,
  getUndeliveredMessages,
  markMessagesDelivered,
};
