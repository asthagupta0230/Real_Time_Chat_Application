require("dotenv").config();
const fs = require("fs");
const path = require("path");
const { createAdapter } = require("@socket.io/redis-adapter");
const { pubClient, subClient } = require("./config/redis");
const express = require("express");
const http = require("http");
const helmet = require("helmet");
const cors = require("cors");
const rateLimit = require("express-rate-limit");
const { Server } = require("socket.io");

const pool = require("./config/db");
const { connectRedis } = require("./config/redis");

const authRoutes = require("./routes/authRoutes");
const messageRoutes = require("./routes/messageRoutes");
const userRoutes = require("./routes/userRoutes");
const socketAuth = require("./middleware/socketAuth");
const messageSocket = require("./sockets/messageSocket");

const app = express();
const server = http.createServer(app);

// 1. Express middleware
app.use(helmet());

const allowedOrigins = (process.env.CLIENT_URL || "http://localhost:5173").split(",").map((origin) => origin.trim());
app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
      return callback(new Error("Origin not allowed by CORS"));
    },
    methods: ["GET", "POST", "PUT", "DELETE"],
    credentials: true,
  }),
);

app.use(express.json({ limit: "32kb" }));

// 2. API routes
const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: "draft-8", legacyHeaders: false, message: { success: false, message: "Too many authentication attempts. Try again later." } });
app.use("/api/auth", authLimiter, authRoutes);
app.use("/api/messages", messageRoutes);
app.use("/api/users", userRoutes);

app.get("/", (req, res) => {
  res.json({
    message: "Secure Chat API is running!",
  });
});

// 3. Socket.IO setup
const io = new Server(server, {
  cors: {
    origin: allowedOrigins,
    methods: ["GET", "POST"],
    credentials: true,
  },
});

// 4. Socket authentication
io.use(socketAuth);

// 5. Register socket events
messageSocket(io);

// 6. Start server

const startServer = async () => {
  try {
    // PostgreSQL connection
    await pool.query("SELECT NOW()");
    await pool.query(
      fs.readFileSync(path.join(__dirname, "config", "schema.sql"), "utf8"),
    );
    console.log("PostgreSQL connected successfully!");

    // Connect Redis clients
    await connectRedis();
    console.log("Redis connected successfully!");

    // Connect Socket.IO with Redis Adapter
    io.adapter(createAdapter(pubClient, subClient));
    console.log("Socket.IO Redis Adapter connected successfully!");

    const PORT = process.env.PORT || 5000;

    server.listen(PORT, () => {
      console.log(`Server running on port ${PORT}`);
    });
  } catch (error) {
    console.error("Server startup failed:", error.message);
    process.exit(1);
  }
};

startServer();



;
