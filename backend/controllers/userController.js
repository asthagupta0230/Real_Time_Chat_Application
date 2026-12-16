const pool = require("../config/db");
const { redisClient } = require("../config/redis");

const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const getUserById = async (req, res) => {
  const { userId } = req.params;

  if (!uuidRegex.test(userId || "")) {
    return res.status(400).json({
      success: false,
      message: "Invalid user ID",
    });
  }

  try {
    const result = await pool.query(
      `SELECT id, username
       FROM users
       WHERE id = $1`,
      [userId],
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    const isOnline = await redisClient.sIsMember("online_users", userId).catch(() => false);
    const lastSeen = isOnline ? null : await redisClient.get(`last_seen:${userId}`).catch(() => null);
    return res.status(200).json({
      success: true,
      user: { ...result.rows[0], is_online: isOnline, last_seen: lastSeen },
    });
  } catch (error) {
    console.error("Get user error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch user",
    });
  }
};

module.exports = { getUserById };
