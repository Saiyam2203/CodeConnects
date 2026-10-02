const express = require('express');
const router = express.Router();
const { deleteComment } = require('../controllers/commentController');
const auth = require('../middleware/auth');
const { writeLimiter } = require('../middleware/rateLimit');

// Standalone comment route for deletion
router.delete('/:id', auth, writeLimiter, deleteComment);

module.exports = router;
