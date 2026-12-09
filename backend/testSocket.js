const { io } = require("socket.io-client");

const token =
  "";

const socket = io("http://localhost:5000", {
  auth: {
    token: token,
  },
});

socket.on("connect", () => {
  console.log("Connected successfully!");
  console.log("Socket ID:", socket.id);
});

socket.on("connect_error", (error) => {
  console.log("Connection failed:", error.message);
});

socket.on("disconnect", () => {
  console.log("Disconnected from server");
});
