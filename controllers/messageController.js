const pool = require("../config/db");

// --------------------
// SAVE MESSAGE
// --------------------

const saveMessage = async (senderId, receiverId, content) => {
  const result = await pool.query(
    `INSERT INTO messages (sender_id, receiver_id, content)
     VALUES ($1, $2, $3)
     RETURNING id, sender_id, receiver_id, content,
               created_at, is_delivered`,
    [senderId, receiverId, content],
  );

  return result.rows[0];
};

// --------------------
// GET CONVERSATION HISTORY
// --------------------

const getMessages = async (req, res) => {
  try {
    const { userId } = req.params;
    const currentUserId = req.user.userId;

    const result = await pool.query(
      `SELECT id, sender_id, receiver_id, content,
              created_at, is_delivered
       FROM messages
       WHERE
         (sender_id = $1 AND receiver_id = $2)
         OR
         (sender_id = $2 AND receiver_id = $1)
       ORDER BY created_at ASC`,
      [currentUserId, userId],
    );

    res.status(200).json({
      success: true,
      count: result.rows.length,
      messages: result.rows,
    });
  } catch (error) {
    console.error("Get messages error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to fetch messages",
    });
  }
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
  getMessages,
  getUndeliveredMessages,
  markMessagesDelivered,
};
