const { pool } = require('../config/db');

function toPublic(row) {
  return { ...row, is_read: !!row.is_read };
}

/**
 * GET /api/notifications?limit=30&before=<id>
 * Own notifications only (derived from JWT, never from client params).
 */
const listNotifications = async (req, res) => {
  try {
    const userId = req.user.id;
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 30, 1), 50);
    const before = parseInt(req.query.before, 10);

    const params = [userId];
    let beforeClause = '';
    if (Number.isFinite(before) && before > 0) {
      beforeClause = 'AND n.id < ?';
      params.push(before);
    }
    params.push(limit);

    const [rows] = await pool.query(
      `SELECT n.id, n.user_id, n.actor_id, n.type, n.post_id, n.message, n.is_read, n.created_at,
        u.name AS actor_name, u.profile_image AS actor_profile_image
       FROM notifications n
       LEFT JOIN users u ON n.actor_id = u.id
       WHERE n.user_id = ? ${beforeClause}
       ORDER BY n.id DESC
       LIMIT ?`,
      params
    );

    res.json({ notifications: rows.map(toPublic) });
  } catch (error) {
    console.error('ListNotifications error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

/** GET /api/notifications/unread-count */
const unreadCount = async (req, res) => {
  try {
    const [rows] = await pool.query(
      'SELECT COUNT(*) AS unread_count FROM notifications WHERE user_id = ? AND is_read = 0',
      [req.user.id]
    );
    res.json({ unread_count: Number(rows[0].unread_count) || 0 });
  } catch (error) {
    console.error('UnreadCount error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

/** PUT /api/notifications/:id/read — only the owner's notification. */
const markAsRead = async (req, res) => {
  try {
    const [result] = await pool.query(
      'UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?',
      [req.params.id, req.user.id]
    );
    if (result.affectedRows === 0) {
      return res.status(404).json({ message: 'Notification not found.' });
    }
    res.json({ message: 'Notification marked as read.' });
  } catch (error) {
    console.error('MarkAsRead error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

/** PUT /api/notifications/read-all */
const markAllAsRead = async (req, res) => {
  try {
    await pool.query('UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0', [req.user.id]);
    res.json({ message: 'All notifications marked as read.' });
  } catch (error) {
    console.error('MarkAllAsRead error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

module.exports = { listNotifications, unreadCount, markAsRead, markAllAsRead };
