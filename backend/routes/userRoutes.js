const express = require("express");
const router = express.Router();

const { getUserById } = require("../controllers/userController");
const authMiddleware = require("../middleware/authMiddleware");

router.get("/:userId", authMiddleware, getUserById);

module.exports = router;
