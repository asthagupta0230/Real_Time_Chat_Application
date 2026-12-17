const test = require("node:test");
const assert = require("node:assert/strict");
const jwt = require("jsonwebtoken");

process.env.JWT_SECRET = "test-only-secret";
const verifyToken = require("../middleware/authMiddleware");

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

test("rejects requests without a Bearer token", () => {
  const response = createResponse();
  let nextCalled = false;

  verifyToken({ headers: {} }, response, () => { nextCalled = true; });

  assert.equal(response.statusCode, 401);
  assert.deepEqual(response.payload, { message: "Access denied. Token required." });
  assert.equal(nextCalled, false);
});

test("rejects an invalid token", () => {
  const response = createResponse();

  verifyToken({ headers: { authorization: "Bearer not-a-token" } }, response, () => {});

  assert.equal(response.statusCode, 401);
  assert.deepEqual(response.payload, { message: "Invalid or expired token" });
});

test("attaches the verified JWT payload and continues", () => {
  const request = { headers: { authorization: `Bearer ${jwt.sign({ userId: "user-1" }, process.env.JWT_SECRET)}` } };
  const response = createResponse();
  let nextCalled = false;

  verifyToken(request, response, () => { nextCalled = true; });

  assert.equal(request.user.userId, "user-1");
  assert.equal(typeof request.user.iat, "number");
  assert.equal(nextCalled, true);
  assert.equal(response.statusCode, null);
});
