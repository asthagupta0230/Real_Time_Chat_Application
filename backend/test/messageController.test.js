const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");

const dbPath = require.resolve("../config/db");
const database = {
  rows: [],
  async query() {
    return { rows: this.rows };
  },
};
const dbModule = new Module(dbPath);
dbModule.filename = dbPath;
dbModule.loaded = true;
dbModule.exports = database;
require.cache[dbPath] = dbModule;

const { getMessages } = require("../controllers/messageController");

const createResponse = () => ({
  statusCode: null,
  payload: null,
  status(code) {
    this.statusCode = code;
    return this;
  },
  json(payload) {
    this.payload = payload;
    return this;
  },
});

test("formats the message history API response and restores chronological order", async () => {
  const newest = { id: "newest", created_at: "2026-12-17T10:00:00.000Z" };
  const oldest = { id: "oldest", created_at: "2026-12-17T09:00:00.000Z" };
  database.rows = [newest, oldest];
  const response = createResponse();

  await getMessages({
    params: { userId: "22222222-2222-4222-8222-222222222222" },
    user: { userId: "11111111-1111-4111-8111-111111111111" },
    query: {},
  }, response);

  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.payload, {
    success: true,
    count: 2,
    messages: [oldest, newest],
    hasMore: false,
  });
});

test("returns the existing error shape for an invalid conversation ID", async () => {
  const response = createResponse();

  await getMessages({
    params: { userId: "not-a-uuid" },
    user: { userId: "11111111-1111-4111-8111-111111111111" },
    query: {},
  }, response);

  assert.equal(response.statusCode, 400);
  assert.deepEqual(response.payload, { success: false, message: "Invalid user ID" });
});
