require("dotenv").config();

const { io } = require("socket.io-client");

const userAToken = process.env.userAToken;
const userBToken = process.env.userBToken;
const userBId = process.env.userBId;

if (!userAToken || !userBToken || !userBId) {
  console.error("Please check userAToken, userBToken and userBId in .env");
  process.exit(1);
}

// Connect both users
const userA = io("http://localhost:5000", {
  auth: { token: userAToken },
});

const userB = io("http://localhost:5000", {
  auth: { token: userBToken },
});

let typingReceived = false;
let stopTypingReceived = false;
let testStarted = false;

// User B receives typing event
userB.on("typing", (data) => {
  console.log("\nUser B received typing event:", data);

  typingReceived = data.userId !== undefined;
});

// User B receives stop_typing event
userB.on("stop_typing", (data) => {
  console.log("\nUser B received stop_typing event:", data);

  stopTypingReceived = data.userId !== undefined;

  if (typingReceived && stopTypingReceived) {
    console.log("\nSUCCESS: Typing indicator test passed!");
  } else {
    console.log("\nTEST FAILED: Invalid event data.");
    process.exitCode = 1;
  }

  cleanup();
});

// User A connection
userA.on("connect", () => {
  console.log("User A connected:", userA.id);
  startTest();
});

// User B connection
userB.on("connect", () => {
  console.log("User B connected:", userB.id);
  startTest();
});

// Send typing events after both users connect
function startTest() {
  if (!userA.connected || !userB.connected || testStarted) {
    return;
  }

  testStarted = true;

  console.log("\nUser A started typing...");

  userA.emit("typing", {
    receiverId: userBId,
  });

  setTimeout(() => {
    console.log("\nUser A stopped typing...");

    userA.emit("stop_typing", {
      receiverId: userBId,
    });
  }, 3000);
}

// Connection errors
userA.on("connect_error", (error) => {
  console.error("User A connection error:", error.message);
});

userB.on("connect_error", (error) => {
  console.error("User B connection error:", error.message);
});

// Cleanup
function cleanup() {
  clearTimeout(testTimeout);
  userA.disconnect();
  userB.disconnect();
}

// Timeout
const testTimeout = setTimeout(() => {
  console.log("\nTEST RESULT:");
  console.log("Typing received:", typingReceived);
  console.log("Stop typing received:", stopTypingReceived);

  console.log("\nTEST FAILED: Both events were not received.");

  process.exitCode = 1;
  cleanup();
}, 10000);
