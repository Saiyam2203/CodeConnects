const express = require('express');
const router = express.Router();
const { listNotifications, unreadCount, markAsRead, markAllAsRead } = require('../controllers/notificationController');
const auth = require('../middleware/auth');

router.get('/', auth, listNotifications);
router.get('/unread-count', auth, unreadCount);
router.put('/read-all', auth, markAllAsRead);
router.put('/:id/read', auth, markAsRead);

module.exports = router;
