const express = require("express");
const router = express.Router();

const { getMessages } = require("../controllers/messageController");
const authMiddleware = require("../middleware/authMiddleware");

// Get conversation history
router.get("/:userId", authMiddleware, getMessages);

module.exports = router;
