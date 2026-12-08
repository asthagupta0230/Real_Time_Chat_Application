const { io } = require("socket.io-client");

// Add fresh JWT tokens received after login
const userAToken =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJ1c2VySWQiOiJmNTdmMDExYy1kYTAwLTQxNjctOGEwOC1iMTliOTMwYTUwM2UiLCJpYXQiOjE3OTY3MzE1MTcsImV4cCI6MTc5NjgxNzkxN30.0ejSh5mjOk8lFJzpOHxScet4oCwKnaOoZkv4lP24LsY";
const userBToken =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJ1c2VySWQiOiJmNDkyN2FhOS02NmMwLTRhMDAtYTkxMi1jMTE2OTVjZDU0ZjAiLCJpYXQiOjE3OTY3MzE1NTIsImV4cCI6MTc5NjgxNzk1Mn0.RP6BxYk4jrK_XhVNjwEN0cwRii5Mk6VmCWgnDJpqrFs";

// User B database ID
const userBId = "f4927aa9-66c0-4a00-a912-c11695cd54f0";

// Connect User A
const userA = io("http://localhost:5000", {
  auth: { token: userAToken },
});

// Connect User B
const userB = io("http://localhost:5000", {
  auth: { token: userBToken },
});

let messageSent = false;

// --------------------
// USER A EVENTS
// --------------------

userA.on("connect", () => {
  console.log("User A connected:", userA.id);

  userA.emit("get_online_users", (response) => {
    console.log("User A online users:", response);
  });

  sendMessage();
});

userA.on("user_online", (data) => {
  console.log("User came online:", data.userId);
});

userA.on("user_offline", (data) => {
  console.log("User went offline:", data.userId);
});

// --------------------
// USER B EVENTS
// --------------------

userB.on("connect", () => {
  console.log("User B connected:", userB.id);

  userB.emit("get_online_users", (response) => {
    console.log("User B online users:", response);
  });

  sendMessage();
});

// Receive message
userB.on("receive_message", (data) => {
  console.log("User B received message:", data);
});

// --------------------
// SEND MESSAGE
// --------------------

function sendMessage() {
  console.log("Checking connections...");

  if (userA.connected && userB.connected && !messageSent) {
    messageSent = true;

    console.log("Sending message from User A...");

    userA.emit(
      "send_message",
      {
        receiverId: userBId,
        content: "Hello! This is my first real-time message.",
      },
      (response) => {
        console.log("Message sending response:", response);

        // Disconnect User B after successful acknowledgement
        if (response && response.success) {
          setTimeout(() => {
            console.log("Disconnecting User B...");
            userB.disconnect();
          }, 3000);
        }
      },
    );
  }
}

// --------------------
// CONNECTION ERRORS
// --------------------

userA.on("connect_error", (error) => {
  console.log("User A connection error:", error.message);
});

userB.on("connect_error", (error) => {
  console.log("User B connection error:", error.message);
});

// --------------------
// DISCONNECTION
// --------------------

userA.on("disconnect", (reason) => {
  console.log("User A disconnected:", reason);
});

userB.on("disconnect", (reason) => {
  console.log("User B disconnected:", reason);
});
