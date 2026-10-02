const { pool } = require('../config/db');
const { emitToUser } = require('./socket');

const ALLOWED_TYPES = new Set(['follow', 'like', 'comment', 'message']);

/**
 * Persist a notification (source of truth = MySQL) and deliver it in
 * realtime via Socket.IO (best-effort; offline users read it on next load).
 * Self-actions never create notifications. Failures must never break the
 * triggering social action, so callers wrap this in try/catch (or rely on
 * the internal catch here).
 */
async function createNotification({ userId, actorId = null, type, postId = null, message = null }) {
  try {
    if (!userId || !ALLOWED_TYPES.has(type)) return null;
    if (actorId && Number(actorId) === Number(userId)) return null; // no self-notifications

    const [result] = await pool.query(
      'INSERT INTO notifications (user_id, actor_id, type, post_id, message) VALUES (?, ?, ?, ?, ?)',
      [userId, actorId, type, postId, message]
    );

    const [rows] = await pool.query(
      `SELECT n.id, n.user_id, n.actor_id, n.type, n.post_id, n.message, n.is_read, n.created_at,
        u.name AS actor_name, u.profile_image AS actor_profile_image
       FROM notifications n
       LEFT JOIN users u ON n.actor_id = u.id
       WHERE n.id = ?`,
      [result.insertId]
    );
    const notification = { ...rows[0], is_read: !!rows[0].is_read };

    emitToUser(userId, 'notification:new', notification);
    return notification;
  } catch (err) {
    console.error('createNotification error:', err.message);
    return null;
  }
}

async function getActorName(actorId) {
  try {
    const [rows] = await pool.query('SELECT name FROM users WHERE id = ?', [actorId]);
    return rows[0]?.name || 'Someone';
  } catch {
    return 'Someone';
  }
}

module.exports = { createNotification, getActorName, ALLOWED_TYPES };
