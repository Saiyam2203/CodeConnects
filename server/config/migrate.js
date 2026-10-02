const { pool } = require('./db');

/**
 * Lightweight auto-migration for existing deployments.
 * Fresh Docker installs are covered by database/schema.sql; this ensures
 * long-lived volumes (created before these features existed) gain the new
 * tables/columns without manual steps. All statements are idempotent.
 */
async function autoMigrate() {
  const [cols] = await pool.query(
    'SELECT COUNT(*) AS n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?',
    ['posts', 'image_url']
  );
  if (!cols[0].n) {
    await pool.query('ALTER TABLE posts ADD COLUMN image_url VARCHAR(500) DEFAULT NULL');
    console.log('🔧 Migration: added posts.image_url');
  }

  // Composite index for the paginated feed (ORDER BY created_at DESC, id DESC).
  const [feedIdx] = await pool.query(
    'SELECT COUNT(*) AS n FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND INDEX_NAME = ?',
    ['posts', 'idx_posts_feed']
  );
  if (!feedIdx[0].n) {
    await pool.query('ALTER TABLE posts ADD INDEX idx_posts_feed (created_at DESC, id DESC)');
    console.log('🔧 Migration: added posts.idx_posts_feed');
  }

  await pool.query(`CREATE TABLE IF NOT EXISTS refresh_tokens (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    token_hash CHAR(64) NOT NULL COMMENT 'SHA-256 of the opaque refresh token',
    expires_at DATETIME NOT NULL,
    revoked_at DATETIME NULL DEFAULT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    UNIQUE KEY unique_token_hash (token_hash),
    INDEX idx_rt_user (user_id, revoked_at, expires_at)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);

  await pool.query(`CREATE TABLE IF NOT EXISTS notifications (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL COMMENT 'Recipient',
    actor_id INT DEFAULT NULL COMMENT 'User who triggered the notification',
    type VARCHAR(30) NOT NULL COMMENT 'follow | like | comment | message',
    post_id INT DEFAULT NULL,
    message VARCHAR(500) DEFAULT NULL,
    is_read TINYINT(1) NOT NULL DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (actor_id) REFERENCES users(id) ON DELETE SET NULL,
    FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE,
    INDEX idx_notifications_user (user_id, is_read, created_at),
    INDEX idx_notifications_created (created_at)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);

  await pool.query(`CREATE TABLE IF NOT EXISTS conversations (
    id INT AUTO_INCREMENT PRIMARY KEY,
    pair_key VARCHAR(32) NOT NULL DEFAULT '',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    last_message_at TIMESTAMP NULL DEFAULT NULL,
    INDEX idx_conversations_last (last_message_at)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);

  // One conversation per 1:1 pair: deterministic "minId_maxId" key + UNIQUE.
  const [pairCols] = await pool.query(
    'SELECT COUNT(*) AS n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?',
    ['conversations', 'pair_key']
  );
  if (!pairCols[0].n) {
    await pool.query("ALTER TABLE conversations ADD COLUMN pair_key VARCHAR(32) NOT NULL DEFAULT ''");
    console.log('🔧 Migration: added conversations.pair_key');
  }

  // Backfill pair_key for rows created before the column existed.
  await pool.query(
    `UPDATE conversations c
      SET c.pair_key = (
        SELECT CONCAT(LEAST(MIN(cp.user_id), MAX(cp.user_id)), '_', GREATEST(MIN(cp.user_id), MAX(cp.user_id)))
        FROM conversation_participants cp
        WHERE cp.conversation_id = c.id
      )
      WHERE c.pair_key = ''`
  );

  // Merge duplicate conversations for the same pair (keeps oldest id,
  // moves its messages over, deletes the dup rows). Heals data created by
  // the pre-constraint check-then-insert race.
  const [dupPairs] = await pool.query(
    `SELECT pair_key FROM conversations WHERE pair_key != '' GROUP BY pair_key HAVING COUNT(*) > 1`
  );
  for (const { pair_key } of dupPairs) {
    const [ids] = await pool.query(
      'SELECT id FROM conversations WHERE pair_key = ? ORDER BY id ASC',
      [pair_key]
    );
    const keepId = ids[0].id;
    const dropIds = ids.slice(1).map((r) => r.id);
    if (dropIds.length === 0) continue;
    await pool.query(
      `UPDATE messages SET conversation_id = ? WHERE conversation_id IN (${dropIds.map(() => '?').join(',')})`,
      [keepId, ...dropIds]
    );
    await pool.query(
      `DELETE FROM conversations WHERE id IN (${dropIds.map(() => '?').join(',')})`,
      dropIds
    ); // participants cascade
    await pool.query(
      `UPDATE conversations SET last_message_at = (SELECT MAX(created_at) FROM messages WHERE conversation_id = ?) WHERE id = ?`,
      [keepId, keepId]
    );
    console.log(`🔧 Migration: merged ${dropIds.length} duplicate conversation(s) for pair ${pair_key}`);
  }

  const [pairIdx] = await pool.query(
    'SELECT COUNT(*) AS n FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND INDEX_NAME = ?',
    ['conversations', 'unique_pair']
  );
  if (!pairIdx[0].n) {
    await pool.query('ALTER TABLE conversations ADD UNIQUE KEY unique_pair (pair_key)');
    console.log('🔧 Migration: added conversations.unique_pair');
  }

  await pool.query(`CREATE TABLE IF NOT EXISTS conversation_participants (
    id INT AUTO_INCREMENT PRIMARY KEY,
    conversation_id INT NOT NULL,
    user_id INT NOT NULL,
    last_read_at TIMESTAMP NULL DEFAULT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    UNIQUE KEY unique_participant (conversation_id, user_id),
    INDEX idx_cp_user (user_id),
    INDEX idx_cp_conversation (conversation_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);

  await pool.query(`CREATE TABLE IF NOT EXISTS messages (
    id INT AUTO_INCREMENT PRIMARY KEY,
    conversation_id INT NOT NULL,
    sender_id INT NOT NULL,
    content TEXT NOT NULL,
    is_read TINYINT(1) NOT NULL DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE,
    FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE,
    INDEX idx_messages_conversation (conversation_id, created_at),
    INDEX idx_messages_sender (sender_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
}

module.exports = { autoMigrate };
