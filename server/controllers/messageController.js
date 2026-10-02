const { pool } = require('../config/db');
const { emitToUser, getIO } = require('../utils/socket');

const MAX_MESSAGE_LENGTH = 2000;

/** Messaging is allowed when a follow relationship exists in either direction. */
async function isConnected(userA, userB) {
  const [rows] = await pool.query(
    `SELECT id FROM connections
     WHERE (follower_id = ? AND following_id = ?)
        OR (follower_id = ? AND following_id = ?)`,
    [userA, userB, userB, userA]
  );
  return rows.length > 0;
}

async function isParticipant(conversationId, userId) {
  const [rows] = await pool.query(
    'SELECT id FROM conversation_participants WHERE conversation_id = ? AND user_id = ?',
    [conversationId, userId]
  );
  return rows.length > 0;
}

async function otherParticipantId(conversationId, userId) {
  const [rows] = await pool.query(
    'SELECT user_id FROM conversation_participants WHERE conversation_id = ? AND user_id != ?',
    [conversationId, userId]
  );
  return rows[0]?.user_id || null;
}

function toPublicMessage(row) {
  return { ...row, is_read: !!row.is_read };
}

/**
 * POST /api/messages/conversations { userId }
 * Returns the existing 1:1 conversation or creates one.
 */
const getOrCreateConversation = async (req, res) => {
  try {
    const me = req.user.id;
    const otherId = parseInt(req.body?.userId, 10);
    if (!Number.isFinite(otherId) || otherId <= 0) {
      return res.status(400).json({ message: 'A valid userId is required.' });
    }
    if (otherId === me) {
      return res.status(400).json({ message: 'You cannot message yourself.' });
    }
    const [users] = await pool.query(
      'SELECT id, name, profile_image FROM users WHERE id = ?',
      [otherId]
    );
    if (users.length === 0) return res.status(404).json({ message: 'User not found.' });
    if (!(await isConnected(me, otherId))) {
      return res.status(403).json({ message: 'You can only message developers you are connected with. Follow them first.' });
    }

    // Deterministic pair key — UNIQUE(unique_pair) makes concurrent creates
    // for the same pair collapse into one row instead of duplicates.
    const pairKey = `${Math.min(me, otherId)}_${Math.max(me, otherId)}`;

    // Existing 1:1 conversation (we never create group conversations).
    const [existing] = await pool.query(
      'SELECT id FROM conversations WHERE pair_key = ? LIMIT 1',
      [pairKey]
    );
    if (existing.length > 0) {
      return res.json({ conversation: await conversationDetail(existing[0].id, me) });
    }

    let conversationId;
    try {
      const [conv] = await pool.query('INSERT INTO conversations (pair_key) VALUES (?)', [pairKey]);
      conversationId = conv.insertId;
      await pool.query(
        'INSERT INTO conversation_participants (conversation_id, user_id) VALUES (?, ?), (?, ?)',
        [conversationId, me, conversationId, otherId]
      );
    } catch (err) {
      if (err && err.code === 'ER_DUP_ENTRY') {
        // Lost the race with a concurrent create — return the winner's row.
        const [winner] = await pool.query('SELECT id FROM conversations WHERE pair_key = ? LIMIT 1', [pairKey]);
        if (winner.length > 0) {
          return res.json({ conversation: await conversationDetail(winner[0].id, me) });
        }
      }
      throw err;
    }
    res.status(201).json({ conversation: await conversationDetail(conversationId, me) });
  } catch (error) {
    console.error('GetOrCreateConversation error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

async function conversationDetail(conversationId, me) {
  const [rows] = await pool.query(
    `SELECT c.id, c.last_message_at,
      other.id AS other_user_id, other.name AS other_user_name,
      other.profile_image AS other_user_profile_image,
      (SELECT content FROM messages WHERE conversation_id = c.id ORDER BY id DESC LIMIT 1) AS last_message,
      (SELECT created_at FROM messages WHERE conversation_id = c.id ORDER BY id DESC LIMIT 1) AS last_message_created_at,
      (SELECT COUNT(*) FROM messages m
        WHERE m.conversation_id = c.id AND m.sender_id != ? AND m.is_read = 0) AS unread_count
     FROM conversations c
     JOIN conversation_participants me_p ON me_p.conversation_id = c.id AND me_p.user_id = ?
     JOIN conversation_participants other_p ON other_p.conversation_id = c.id AND other_p.user_id != ?
     JOIN users other ON other.id = other_p.user_id
     WHERE c.id = ?`,
    [me, me, me, conversationId]
  );
  if (rows.length === 0) return null;
  return { ...rows[0], unread_count: Number(rows[0].unread_count) || 0 };
}

/** GET /api/messages/conversations — inbox ordered by recent activity. */
const listConversations = async (req, res) => {
  try {
    const me = req.user.id;
    const [rows] = await pool.query(
      `SELECT c.id, c.last_message_at,
        other.id AS other_user_id, other.name AS other_user_name,
        other.profile_image AS other_user_profile_image,
        (SELECT content FROM messages WHERE conversation_id = c.id ORDER BY id DESC LIMIT 1) AS last_message,
        (SELECT created_at FROM messages WHERE conversation_id = c.id ORDER BY id DESC LIMIT 1) AS last_message_created_at,
        (SELECT COUNT(*) FROM messages m
          WHERE m.conversation_id = c.id AND m.sender_id != ? AND m.is_read = 0) AS unread_count
       FROM conversations c
       JOIN conversation_participants me_p ON me_p.conversation_id = c.id AND me_p.user_id = ?
       JOIN conversation_participants other_p ON other_p.conversation_id = c.id AND other_p.user_id != ?
       JOIN users other ON other.id = other_p.user_id
       ORDER BY COALESCE(c.last_message_at, c.created_at) DESC`,
      [me, me, me]
    );
    res.json({
      conversations: rows.map((r) => ({ ...r, unread_count: Number(r.unread_count) || 0 })),
    });
  } catch (error) {
    console.error('ListConversations error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

/** GET /api/messages/conversations/:id/messages?limit=50&before=<id> */
const getMessages = async (req, res) => {
  try {
    const me = req.user.id;
    const conversationId = parseInt(req.params.id, 10);
    if (!(await isParticipant(conversationId, me))) {
      return res.status(403).json({ message: 'You do not have access to this conversation.' });
    }
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 50, 1), 100);
    const before = parseInt(req.query.before, 10);
    const params = [conversationId];
    let beforeClause = '';
    if (Number.isFinite(before) && before > 0) {
      beforeClause = 'AND m.id < ?';
      params.push(before);
    }
    params.push(limit);
    const [rows] = await pool.query(
      `SELECT m.id, m.conversation_id, m.sender_id, m.content, m.is_read, m.created_at,
        u.name AS sender_name, u.profile_image AS sender_profile_image
       FROM messages m
       JOIN users u ON m.sender_id = u.id
       WHERE m.conversation_id = ? ${beforeClause}
       ORDER BY m.id DESC
       LIMIT ?`,
      params
    );
    // Chronological for the chat window.
    res.json({ messages: rows.map(toPublicMessage).reverse() });
  } catch (error) {
    console.error('GetMessages error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

/** POST /api/messages/conversations/:id/messages { content } */
const sendMessage = async (req, res) => {
  try {
    const me = req.user.id; // sender is ALWAYS the authenticated user
    const conversationId = parseInt(req.params.id, 10);
    const { content } = req.body || {};

    if (!content || !String(content).trim()) {
      return res.status(400).json({ message: 'Message content is required.' });
    }
    if (String(content).length > MAX_MESSAGE_LENGTH) {
      return res.status(400).json({ message: `Message is too long (max ${MAX_MESSAGE_LENGTH} characters).` });
    }
    if (!(await isParticipant(conversationId, me))) {
      return res.status(403).json({ message: 'You do not have access to this conversation.' });
    }

    const text = String(content).trim();
    const [result] = await pool.query(
      'INSERT INTO messages (conversation_id, sender_id, content) VALUES (?, ?, ?)',
      [conversationId, me, text]
    );
    await pool.query('UPDATE conversations SET last_message_at = NOW() WHERE id = ?', [conversationId]);

    const [rows] = await pool.query(
      `SELECT m.id, m.conversation_id, m.sender_id, m.content, m.is_read, m.created_at,
        u.name AS sender_name, u.profile_image AS sender_profile_image
       FROM messages m
       JOIN users u ON m.sender_id = u.id
       WHERE m.id = ?`,
      [result.insertId]
    );
    const message = toPublicMessage(rows[0]);

    // Realtime delivery to the other participant (persisted in MySQL first).
    // Plain-text content is rendered as text on the client (no HTML), so no
    // stored XSS is possible.
    const otherId = await otherParticipantId(conversationId, me);
    if (otherId) {
      emitToUser(otherId, 'message:new', message);
      // Lightweight notification for the recipient's bell (best-effort).
      const { createNotification } = require('../utils/notifications');
      const preview = text.length > 80 ? `${text.slice(0, 80).trim()}…` : text;
      await createNotification({
        userId: otherId,
        actorId: me,
        type: 'message',
        message: `${message.sender_name}: ${preview}`,
      });
    }

    res.status(201).json({ message: 'Message sent.', data: message });
  } catch (error) {
    console.error('SendMessage error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

/** PUT /api/messages/conversations/:id/read */
const markConversationRead = async (req, res) => {
  try {
    const me = req.user.id;
    const conversationId = parseInt(req.params.id, 10);
    if (!(await isParticipant(conversationId, me))) {
      return res.status(403).json({ message: 'You do not have access to this conversation.' });
    }
    await pool.query(
      'UPDATE messages SET is_read = 1 WHERE conversation_id = ? AND sender_id != ? AND is_read = 0',
      [conversationId, me]
    );
    await pool.query(
      'UPDATE conversation_participants SET last_read_at = NOW() WHERE conversation_id = ? AND user_id = ?',
      [conversationId, me]
    );
    res.json({ message: 'Conversation marked as read.' });
  } catch (error) {
    console.error('MarkConversationRead error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

/** GET /api/messages/unread-count */
const unreadCount = async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT COUNT(*) AS unread_count FROM messages m
       JOIN conversation_participants cp ON cp.conversation_id = m.conversation_id
       WHERE cp.user_id = ? AND m.sender_id != ? AND m.is_read = 0`,
      [req.user.id, req.user.id]
    );
    res.json({ unread_count: Number(rows[0].unread_count) || 0 });
  } catch (error) {
    console.error('MessageUnreadCount error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

/**
 * Optional realtime helpers over the existing socket connection.
 * Message send itself stays on REST (persistence first); sockets only push.
 * Supports a lightweight typing indicator relay between participants.
 */
function registerMessageSocketHandlers() {
  const io = getIO();
  if (!io) return;
  io.on('connection', (socket) => {
    socket.on('message:typing', async ({ conversationId } = {}) => {
      try {
        const id = parseInt(conversationId, 10);
        if (!Number.isFinite(id)) return;
        if (!(await isParticipant(id, socket.userId))) return;
        const otherId = await otherParticipantId(id, socket.userId);
        if (otherId) emitToUser(otherId, 'message:typing', { conversationId: id, userId: socket.userId });
      } catch {
        // ignore typing errors
      }
    });
  });
}

module.exports = {
  getOrCreateConversation,
  listConversations,
  getMessages,
  sendMessage,
  markConversationRead,
  unreadCount,
  registerMessageSocketHandlers,
};
