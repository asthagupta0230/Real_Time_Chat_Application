const {
  saveMessage,
  getUndeliveredMessages,
  markMessagesDelivered,
  markMessagesRead,
  markConversationRead,
} = require("../controllers/messageController");
const { redisClient } = require("../config/redis");

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const messageSocket = (io) => {
  const presenceCleanup = setInterval(async () => {
    try {
      const onlineIds = await redisClient.sMembers("online_users");
      for (const id of onlineIds) {
        const exists = await redisClient.exists(`presence:${id}`);
        if (!exists) {
          const removed = await redisClient.sRem("online_users", id);
          if (removed) {
            const lastSeen = new Date().toISOString();
            await redisClient.set(`last_seen:${id}`, lastSeen, { EX: 60 * 60 * 24 * 30 });
            io.emit("user_offline", { userId: id, lastSeen });
          }
        }
      }
    } catch (error) { console.error("Presence cleanup error:", error); }
  }, 30000);
  presenceCleanup.unref?.();

  io.on("connection", async (socket) => {
    const userId = String(socket.user.userId);
    const userRoom = `user_${userId}`;
    try {
      await socket.join(userRoom);
      const firstConnection = await redisClient.sAdd("online_users", userId);
      await redisClient.set(`presence:${userId}`, "1", { EX: 90 });
      const heartbeat = setInterval(() => {
        redisClient.set(`presence:${userId}`, "1", { EX: 90 }).catch((error) => console.error("Presence heartbeat error:", error));
      }, 30000);
      if (firstConnection) io.emit("user_online", { userId, lastSeen: null });

      socket.on("get_online_users", async (callback) => {
        try { callback?.({ success: true, onlineUsers: await redisClient.sMembers("online_users") }); }
        catch (error) { console.error("Online users error:", error); callback?.({ success: false, message: "Failed to fetch online users" }); }
      });

      socket.on("typing", ({ receiverId } = {}) => {
        if (UUID.test(receiverId || "") && receiverId !== userId) socket.to(`user_${receiverId}`).emit("typing", { userId });
      });
      socket.on("stop_typing", ({ receiverId } = {}) => {
        if (UUID.test(receiverId || "") && receiverId !== userId) socket.to(`user_${receiverId}`).emit("stop_typing", { userId });
      });

      // The receiver acknowledges after the message has reached its client.
      socket.on("message_delivered_ack", async ({ messageId } = {}) => {
        try {
          if (!UUID.test(messageId || "")) return;
          const updated = await markMessagesDelivered([messageId], userId);
          for (const row of updated) io.to(`user_${row.sender_id}`).emit("message_status", {
            messageId: row.id, status: "delivered", deliveredAt: row.delivered_at,
          });
        } catch (error) { console.error("Delivery acknowledgement error:", error); }
      });

      socket.on("mark_conversation_read", async ({ senderId } = {}, callback) => {
        try {
          if (!UUID.test(senderId || "") || senderId === userId) return callback?.({ success: false, message: "Invalid conversation" });
          const rows = await markConversationRead(senderId, userId);
          if (rows.length) io.to(`user_${senderId}`).emit("messages_read", {
            messageIds: rows.map((row) => row.id), readAt: rows[0].read_at,
          });
          callback?.({ success: true, updated: rows.length });
        } catch (error) {
          console.error("Conversation read receipt error:", error);
          callback?.({ success: false, message: "Could not update read receipts" });
        }
      });

      socket.on("mark_messages_read", async ({ messageIds, senderId } = {}, callback) => {
        try {
          if (!UUID.test(senderId || "") || senderId === userId || !Array.isArray(messageIds)) {
            return callback?.({ success: false, message: "Invalid read receipt request" });
          }
          const ids = [...new Set(messageIds.filter((id) => UUID.test(id)))].slice(0, 100);
          if (!ids.length) return callback?.({ success: true, updated: 0 });
          const rows = await markMessagesRead(ids, userId);
          const grouped = new Map();
          for (const row of rows) {
            const key = String(row.sender_id);
            if (!grouped.has(key)) grouped.set(key, []);
            grouped.get(key).push(row.id);
          }
          for (const [actualSenderId, ids] of grouped) {
            io.to(`user_${actualSenderId}`).emit("messages_read", { messageIds: ids, readAt: rows[0].read_at });
          }
          callback?.({ success: true, updated: rows.length });
        } catch (error) {
          console.error("Read receipt error:", error);
          callback?.({ success: false, message: "Could not update read receipts" });
        }
      });

      socket.on("send_message", async (data, callback) => {
        try {
          const { receiverId, content } = data || {};
          if (!UUID.test(receiverId || "")) return callback?.({ success: false, message: "Invalid receiver ID" });
          if (receiverId === userId) return callback?.({ success: false, message: "Cannot message yourself" });
          if (typeof content !== "string" || !content.trim() || content.length > 5000) {
            return callback?.({ success: false, message: "Message must contain 1-5000 characters" });
          }
          const savedMessage = await saveMessage(userId, receiverId, content.trim());
          const receiverSockets = await io.in(`user_${receiverId}`).fetchSockets();
          if (receiverSockets.length) io.to(`user_${receiverId}`).emit("receive_message", savedMessage);
          callback?.({ success: true, delivered: false, message: savedMessage });
        } catch (error) {
          console.error("Message error:", error);
          callback?.({ success: false, message: "Failed to send message" });
        }
      });

      // Pending messages are acknowledged individually by the receiving client.
      const pendingMessages = await getUndeliveredMessages(userId);
      for (const message of pendingMessages) socket.emit("receive_message", message);

      socket.on("disconnect", async () => {
        clearInterval(heartbeat);
        try {
          const remainingSockets = await io.in(userRoom).fetchSockets();
          if (!remainingSockets.length) {
            await redisClient.del(`presence:${userId}`);
            await redisClient.sRem("online_users", userId);
            const lastSeen = new Date().toISOString();
            await redisClient.set(`last_seen:${userId}`, lastSeen, { EX: 60 * 60 * 24 * 30 });
            io.emit("user_offline", { userId, lastSeen });
          }
        } catch (error) { console.error("Disconnect status error:", error); }
      });
    } catch (error) {
      console.error("Socket setup error:", error);
      socket.disconnect(true);
    }
  });
};
module.exports = messageSocket;
