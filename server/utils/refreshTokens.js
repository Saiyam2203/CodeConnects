const crypto = require('crypto');
const { pool } = require('../config/db');

/**
 * Opaque refresh-token lifecycle.
 *
 * - Tokens are 48 random bytes (hex-encoded); only the SHA-256 hash is
 *   stored, so a database leak never yields usable sessions.
 * - Rotation: every use revokes the presented token and issues a new one.
 *   If an already-revoked token is presented (reuse after rotation), all of
 *   that user's sessions are revoked — classic stolen-token containment.
 * - Expired tokens are cleaned opportunistically on issue.
 */

function hashToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

function unauthorized(message) {
  const err = new Error(message);
  err.status = 401;
  return err;
}

async function issueRefreshToken(userId) {
  const token = crypto.randomBytes(48).toString('hex');
  const days = Number(process.env.REFRESH_TOKEN_TTL_DAYS) || 7;
  const expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  await pool.query(
    'INSERT INTO refresh_tokens (user_id, token_hash, expires_at) VALUES (?, ?, ?)',
    [userId, hashToken(token), expiresAt]
  );
  // Best-effort cleanup; never fail issuance because of it.
  pool.query('DELETE FROM refresh_tokens WHERE expires_at < NOW()').catch(() => {});
  return { token, expiresAt };
}

async function rotateRefreshToken(presentedToken) {
  if (!presentedToken) throw unauthorized('No session. Please login again.');
  const [rows] = await pool.query(
    'SELECT id, user_id, expires_at, revoked_at FROM refresh_tokens WHERE token_hash = ?',
    [hashToken(presentedToken)]
  );
  if (rows.length === 0) throw unauthorized('Invalid session. Please login again.');
  const row = rows[0];

  if (row.revoked_at) {
    // Token reuse after rotation — assume theft, revoke everything for the user.
    await pool.query(
      'UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = ? AND revoked_at IS NULL',
      [row.user_id]
    );
    throw unauthorized('Session compromised. All sessions revoked — please login again.');
  }
  if (new Date(row.expires_at).getTime() <= Date.now()) {
    throw unauthorized('Session expired. Please login again.');
  }

  await pool.query('UPDATE refresh_tokens SET revoked_at = NOW() WHERE id = ?', [row.id]);
  const { token } = await issueRefreshToken(row.user_id);
  return { userId: row.user_id, token };
}

async function revokeRefreshToken(presentedToken) {
  if (!presentedToken) return;
  await pool.query('UPDATE refresh_tokens SET revoked_at = NOW() WHERE token_hash = ?', [
    hashToken(presentedToken),
  ]);
}

module.exports = { hashToken, issueRefreshToken, rotateRefreshToken, revokeRefreshToken };
