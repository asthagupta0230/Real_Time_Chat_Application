const pool = require("../config/db");

// --------------------
// SAVE MESSAGE
// --------------------

const saveMessage = async (senderId, receiverId, content) => {
  const result = await pool.query(
    `WITH inserted_message AS (
       INSERT INTO messages (sender_id, receiver_id, content)
       VALUES ($1, $2, $3)
       RETURNING id, sender_id, receiver_id, content,
                 created_at, is_delivered
     )
     SELECT inserted_message.id,
            inserted_message.sender_id,
            inserted_message.receiver_id,
            inserted_message.content,
            inserted_message.created_at,
            inserted_message.is_delivered,
            sender.username AS sender_username
     FROM inserted_message
     JOIN users AS sender ON sender.id = inserted_message.sender_id`,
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
      `SELECT messages.id, messages.sender_id, messages.receiver_id,
              messages.content, messages.created_at, messages.is_delivered,
              sender.username AS sender_username
       FROM messages
       JOIN users AS sender ON sender.id = messages.sender_id
       WHERE
         (messages.sender_id = $1 AND messages.receiver_id = $2)
         OR
         (messages.sender_id = $2 AND messages.receiver_id = $1)
       ORDER BY messages.created_at ASC`,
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
    `SELECT messages.id, messages.sender_id, messages.receiver_id,
            messages.content, messages.created_at,
            sender.username AS sender_username
     FROM messages
     JOIN users AS sender ON sender.id = messages.sender_id
     WHERE messages.receiver_id = $1
     AND messages.is_delivered = false
     ORDER BY messages.created_at ASC`,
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
