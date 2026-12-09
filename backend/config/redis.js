const { createClient } = require("redis");

const redisClient = createClient({
  url: process.env.REDIS_URL,
});

redisClient.on("error", (err) => {
  console.error("Redis Error:", err);
});

// Create separate Pub/Sub connections
const pubClient = redisClient.duplicate();
const subClient = redisClient.duplicate();

const connectRedis = async () => {
  await Promise.all([
    redisClient.connect(),
    pubClient.connect(),
    subClient.connect(),
  ]);

  console.log("Redis clients connected successfully!");
};

module.exports = {
  redisClient,
  pubClient,
  subClient,
  connectRedis,
};
