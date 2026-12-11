const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
require('dotenv').config();

/**
 * Database connection pool.
 *
 * Works unchanged against local MySQL, the Docker `db` service, and managed
 * MySQL-compatible providers (TiDB Cloud Starter, Aiven, PlanetScale, RDS).
 * Managed providers usually need a non-default port, TLS, and a bounded
 * connection lifetime — all controlled from the environment (see .env.example).
 */

// Stamped on each pooled socket so we can retire it before the provider does.
const CONNECTION_BORN_AT = Symbol('ccConnectionBornAt');

function boolFromEnv(name, fallback = false) {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(String(raw).trim().toLowerCase());
}

function numberFromEnv(name, fallback, min = 1) {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  const value = Number(raw);
  return Number.isFinite(value) && value >= min ? value : fallback;
}

/**
 * TLS settings for managed providers.
 *
 * DB_SSL=true turns it on. DB_SSL_CA points at the CA bundle downloaded from
 * the provider's console; when omitted, Node's built-in trust store is used
 * (fine for providers with publicly-trusted certificates, e.g. TiDB Cloud).
 */
function buildSslConfig() {
  if (!boolFromEnv('DB_SSL')) return undefined;

  const ssl = {
    minVersion: process.env.DB_SSL_MIN_VERSION || 'TLSv1.2',
    rejectUnauthorized: boolFromEnv('DB_SSL_REJECT_UNAUTHORIZED', true),
  };

  if (process.env.DB_SSL_CA) {
    const caPath = path.resolve(process.cwd(), process.env.DB_SSL_CA);
    try {
      ssl.ca = fs.readFileSync(caPath);
    } catch (err) {
      throw new Error(`DB_SSL_CA is set but not readable at ${caPath}: ${err.message}`);
    }
  }

  return ssl;
}

const dbHost = process.env.DB_HOST || 'localhost';
const dbPort = numberFromEnv('DB_PORT', 3306);
const dbName = process.env.DB_NAME || 'codeconnects';

// Create a connection pool for better performance and connection management
const pool = mysql.createPool({
  host: dbHost,
  port: dbPort,
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: dbName,
  // TLS only when asked for (managed providers); local MySQL stays plaintext.
  ssl: buildSslConfig(),
  waitForConnections: true,
  connectionLimit: numberFromEnv('DB_CONNECTION_LIMIT', 10),
  // Keep only a couple of warm sockets; the rest are closed when idle so the
  // provider's connection quota (and free-tier RU bill) is not held hostage.
  maxIdle: numberFromEnv('DB_MAX_IDLE', 2, 0),
  idleTimeout: numberFromEnv('DB_IDLE_TIMEOUT_MS', 60_000),
  connectTimeout: numberFromEnv('DB_CONNECT_TIMEOUT_MS', 10_000),
  // Detect half-open sockets (NAT/LB idle timers) instead of failing a query.
  enableKeepAlive: true,
  keepAliveInitialDelay: numberFromEnv('DB_KEEPALIVE_DELAY_MS', 10_000),
  queueLimit: 0,
});

/**
 * Recycle connections older than DB_MAX_LIFETIME_MS.
 *
 * TiDB Cloud Starter terminates sockets after ~30 minutes, and managed
 * providers behind load balancers can drop them even sooner. mysql2 has no
 * `maxLifetime` option, so we wrap the core pool's acquire path: stale sockets
 * are destroyed *before* being handed to a query (never mid-query) and a fresh
 * one is opened instead. Set DB_MAX_LIFETIME_MS=0 to disable.
 */
function recycleStaleConnections(corePool, maxLifetimeMs) {
  if (!corePool || typeof corePool.getConnection !== 'function' || !maxLifetimeMs) return;

  const acquire = corePool.getConnection.bind(corePool);
  corePool.getConnection = function getConnectionWithRotation(callback) {
    acquire((err, connection) => {
      if (err) return callback(err);

      const bornAt = connection[CONNECTION_BORN_AT] || (connection[CONNECTION_BORN_AT] = Date.now());
      if (Date.now() - bornAt < maxLifetimeMs) return callback(null, connection);

      connection.destroy();
      acquire((retryErr, fresh) => {
        if (fresh) fresh[CONNECTION_BORN_AT] = Date.now();
        callback(retryErr, fresh);
      });
    });
  };
}

recycleStaleConnections(pool.pool, numberFromEnv('DB_MAX_LIFETIME_MS', 5 * 60 * 1000, 0));

// Connection info is safe to log — credentials are never included.
const target = `${dbHost}:${dbPort}/${dbName}${boolFromEnv('DB_SSL') ? ' (TLS)' : ''}`;

// Test the database connection on startup (with retries for Docker startup
// ordering and for managed instances that scale to zero when idle).
async function testConnection(retries = numberFromEnv('DB_CONNECT_RETRIES', 10), delayMs = 3000) {
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const connection = await pool.getConnection();
      console.log(`✅ Database connected: ${target}`);
      connection.release();
      return;
    } catch (error) {
      console.error(`❌ Database connection failed (attempt ${attempt}/${retries}) [${target}]:`, error.message);
      if (attempt === retries) {
        console.error('❌ Could not reach the database after retries. Exiting.');
        process.exit(1);
      }
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
}

module.exports = { pool, testConnection, dbHost, dbPort, dbName };
