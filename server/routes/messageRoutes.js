const express = require('express');
const router = express.Router();
const {
  getOrCreateConversation,
  listConversations,
  getMessages,
  sendMessage,
  markConversationRead,
  unreadCount,
} = require('../controllers/messageController');
const auth = require('../middleware/auth');
const { writeLimiter } = require('../middleware/rateLimit');

router.get('/conversations', auth, listConversations);
router.post('/conversations', auth, writeLimiter, getOrCreateConversation);
router.get('/unread-count', auth, unreadCount);
router.get('/conversations/:id/messages', auth, getMessages);
router.post('/conversations/:id/messages', auth, writeLimiter, sendMessage);
router.put('/conversations/:id/read', auth, markConversationRead);

module.exports = router;
