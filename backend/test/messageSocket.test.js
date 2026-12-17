const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");

const controllerPath = require.resolve("../controllers/messageController");
const redisPath = require.resolve("../config/redis");
const socketPath = require.resolve("../sockets/messageSocket");
let saveCalls = 0;
let readRows = [];

const installStub = (filename, exports) => {
  const stub = new Module(filename);
  stub.filename = filename;
  stub.loaded = true;
  stub.exports = exports;
  require.cache[filename] = stub;
};

installStub(controllerPath, {
  saveMessage: async () => { saveCalls += 1; return {}; },
  getUndeliveredMessages: async () => [],
  markMessagesDelivered: async () => [],
  markMessagesRead: async () => readRows,
  markConversationRead: async () => [],
});
installStub(redisPath, {
  redisClient: {
    sMembers: async () => [],
    sAdd: async () => 1,
    set: async () => {},
    del: async () => {},
    sRem: async () => 1,
    exists: async () => 1,
  },
});
const messageSocket = require("../sockets/messageSocket");

test("rejects invalid send_message payloads without saving a message", async () => {
  saveCalls = 0;
  let connectHandler;
  const io = {
    on(event, handler) {
      if (event === "connection") connectHandler = handler;
    },
    emit() {},
    to() { return { emit() {} }; },
    in() { return { fetchSockets: async () => [] }; },
  };
  const socketHandlers = {};
  const socket = {
    user: { userId: "11111111-1111-4111-8111-111111111111" },
    join: async () => {},
    on(event, handler) { socketHandlers[event] = handler; },
    emit() {},
    to() { return { emit() {} }; },
    disconnect() {},
  };
  messageSocket(io);
  await connectHandler(socket);

  const invalidPayloads = [
    [{ receiverId: "not-a-uuid", content: "Hello" }, "Invalid receiver ID"],
    [{ receiverId: socket.user.userId, content: "Hello" }, "Cannot message yourself"],
    [{ receiverId: "22222222-2222-4222-8222-222222222222", content: "   " }, "Message must contain 1-5000 characters"],
    [{ receiverId: "22222222-2222-4222-8222-222222222222", content: "x".repeat(5001) }, "Message must contain 1-5000 characters"],
  ];

  for (const [payload, message] of invalidPayloads) {
    let response;
    await socketHandlers.send_message(payload, (result) => { response = result; });
    assert.deepEqual(response, { success: false, message });
  }
  assert.equal(saveCalls, 0);

  await socketHandlers.disconnect();
});

test("emits read receipts to the original sender with the updated message IDs", async () => {
  const receiverId = "11111111-1111-4111-8111-111111111111";
  const senderId = "22222222-2222-4222-8222-222222222222";
  const messageId = "33333333-3333-4333-8333-333333333333";
  const readAt = "2026-01-01T00:00:02.000Z";
  readRows = [{ id: messageId, sender_id: senderId, read_at: readAt }];
  const emitted = [];
  let connectHandler;
  const io = {
    on(event, handler) {
      if (event === "connection") connectHandler = handler;
    },
    emit() {},
    to(room) {
      return { emit: (event, payload) => emitted.push({ room, event, payload }) };
    },
    in() { return { fetchSockets: async () => [] }; },
  };
  const socketHandlers = {};
  const socket = {
    user: { userId: receiverId },
    join: async () => {},
    on(event, handler) { socketHandlers[event] = handler; },
    emit() {},
    to() { return { emit() {} }; },
    disconnect() {},
  };
  messageSocket(io);
  await connectHandler(socket);

  let response;
  await socketHandlers.mark_messages_read(
    { senderId, messageIds: [messageId] },
    (result) => { response = result; },
  );

  assert.deepEqual(emitted, [{
    room: `user_${senderId}`,
    event: "messages_read",
    payload: { messageIds: [messageId], readAt },
  }]);
  assert.deepEqual(response, { success: true, updated: 1 });
  await socketHandlers.disconnect();
  readRows = [];
});

test.after(() => {
  delete require.cache[socketPath];
  delete require.cache[controllerPath];
  delete require.cache[redisPath];
});
