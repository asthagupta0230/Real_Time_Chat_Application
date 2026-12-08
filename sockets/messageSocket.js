const {
  saveMessage,
  getUndeliveredMessages,
  markMessagesDelivered,
} = require("../controllers/messageController");

const { redisClient } = require("../config/redis");

const messageSocket = (io) => {
  io.on("connection", async (socket) => {
    const userId = socket.user.userId;
    const userRoom = `user_${userId}`;

    console.log("User connected:", userId);

    try {
      // 1. Join user's private room
      await socket.join(userRoom);

      // 2. Add user to Redis online users
      await redisClient.sAdd("online_users", userId);

      // 3. Notify other users
      io.emit("user_online", { userId });

      console.log("User is online:", userId);

      // 4. Get current online users
      socket.on("get_online_users", async (callback) => {
        try {
          const onlineUsers = await redisClient.sMembers("online_users");

          callback?.({
            success: true,
            onlineUsers,
          });
        } catch (error) {
          console.error("Online users error:", error);

          callback?.({
            success: false,
            message: "Failed to fetch online users",
          });
        }
      });

      // 5. Typing indicator
      socket.on("typing", (data) => {
        try {
          const { receiverId } = data || {};

          const uuidRegex =
            /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

          if (!uuidRegex.test(receiverId || "") || receiverId === userId) {
            return;
          }

          // Notify receiver
          socket.to(`user_${receiverId}`).emit("typing", {
            userId,
          });

          console.log(`User ${userId} is typing to ${receiverId}`);
        } catch (error) {
          console.error("Typing event error:", error);
        }
      });

      // 6. Stop typing indicator
      socket.on("stop_typing", (data) => {
        try {
          const { receiverId } = data || {};

          const uuidRegex =
            /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

          if (!uuidRegex.test(receiverId || "") || receiverId === userId) {
            return;
          }

          // Notify receiver
          socket.to(`user_${receiverId}`).emit("stop_typing", {
            userId,
          });

          console.log(`User ${userId} stopped typing to ${receiverId}`);
        } catch (error) {
          console.error("Stop typing event error:", error);
        }
      });

      // 7. Listen for incoming messages
      socket.on("send_message", async (data, callback) => {
        try {
          const { receiverId, content } = data || {};

          const uuidRegex =
            /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

          // Validate receiver ID
          if (!uuidRegex.test(receiverId || "")) {
            return callback?.({
              success: false,
              message: "Invalid receiver ID",
            });
          }

          // Validate message content
          if (
            typeof content !== "string" ||
            !content.trim() ||
            content.length > 5000
          ) {
            return callback?.({
              success: false,
              message: "Message must contain 1-5000 characters",
            });
          }

          // Prevent messaging yourself
          if (receiverId === userId) {
            return callback?.({
              success: false,
              message: "Cannot message yourself",
            });
          }

          // Save message in PostgreSQL
          const savedMessage = await saveMessage(
            userId,
            receiverId,
            content.trim(),
          );

          const receiverRoom = `user_${receiverId}`;

          // Check receiver's active connections
          const receiverSockets = await io.in(receiverRoom).fetchSockets();

          let delivered = false;

          if (receiverSockets.length > 0) {
            // Receiver is online
            io.to(receiverRoom).emit("receive_message", savedMessage);

            // Mark message as delivered
            await markMessagesDelivered([savedMessage.id]);

            delivered = true;

            console.log("Message delivered to:", receiverId);
          } else {
            // Receiver is offline
            console.log("Receiver offline. Message saved:", receiverId);
          }

          callback?.({
            success: true,
            delivered,
            message: savedMessage,
          });
        } catch (error) {
          console.error("Message error:", error);

          callback?.({
            success: false,
            message: "Failed to send message",
          });
        }
      });

      // 8. Deliver pending messages when user connects
      const pendingMessages = await getUndeliveredMessages(userId);

      if (pendingMessages.length > 0) {
        console.log("Pending messages found:", pendingMessages.length);

        // Send pending messages
        pendingMessages.forEach((message) => {
          socket.emit("receive_message", message);
        });

        // Mark pending messages as delivered
        const messageIds = pendingMessages.map((message) => message.id);

        await markMessagesDelivered(messageIds);

        console.log("Pending messages delivered:", messageIds.length);
      } else {
        console.log("No pending messages for:", userId);
      }

      // 9. Handle disconnection
      socket.on("disconnect", async () => {
        try {
          const remainingSockets = await io.in(userRoom).fetchSockets();

          // Check if user has other active connections
          if (remainingSockets.length === 0) {
            await redisClient.sRem("online_users", userId);

            io.emit("user_offline", { userId });

            console.log("User went offline:", userId);
          }

          console.log("User disconnected:", userId);
        } catch (error) {
          console.error("Disconnect status error:", error);
        }
      });
    } catch (error) {
      console.error("Socket setup error:", error);
      socket.disconnect(true);
    }
  });
};

module.exports = messageSocket;
