const rateLimit = require('express-rate-limit');

/**
 * Tiered rate limiting.
 *
 * Tiers (all tunable via environment variables):
 * - general:  generous backstop for all /api traffic (600 req / 15 min / IP).
 *              Normal SPA usage (feed, polling unread counts) stays far below.
 * - login:    10 *failed* attempts / 15 min / IP. `skipSuccessfulRequests`
 *              means legitimate logins never consume budget — this is pure
 *              brute-force / credential-stuffing protection.
 * - register: 10 attempts / hour / IP. Registrations are rare and expensive
 *              (bcrypt); this blocks mass account creation.
 * - write:    150 mutating requests / 15 min / IP (~10/min sustained).
 *              Chatty-but-legit use (messaging, likes) fits; spam bursts don't.
 *
 * Keying: default keyGenerator uses req.ip, which is the real client IP
 * because server.js sets `trust proxy: 1` for the single nginx hop
 * (nginx forwards X-Forwarded-For). All limiters answer HTTP 429 with a
 * JSON body matching the app's existing error shape.
 */

const num = (value, fallback) => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};

function jsonHandler(message) {
  return (req, res) => {
    res.status(429).json({ message });
  };
}

function base(options) {
  return rateLimit({
    standardHeaders: true, // RateLimit-* headers
    legacyHeaders: false, // no X-RateLimit-* headers
    ...options,
  });
}

const generalLimiter = base({
  windowMs: num(process.env.RATE_LIMIT_WINDOW_MS, 15 * 60 * 1000),
  limit: num(process.env.RATE_LIMIT_MAX, 600),
  handler: jsonHandler('Too many requests. Please slow down and try again later.'),
});

const loginLimiter = base({
  windowMs: num(process.env.RATE_LIMIT_LOGIN_WINDOW_MS, 15 * 60 * 1000),
  limit: num(process.env.RATE_LIMIT_LOGIN_MAX, 10),
  skipSuccessfulRequests: true,
  handler: jsonHandler('Too many login attempts. Please try again later.'),
});

const registerLimiter = base({
  windowMs: num(process.env.RATE_LIMIT_REGISTER_WINDOW_MS, 60 * 60 * 1000),
  limit: num(process.env.RATE_LIMIT_REGISTER_MAX, 10),
  skipSuccessfulRequests: true,
  handler: jsonHandler('Too many accounts created from this address. Please try again later.'),
});

const writeLimiter = base({
  windowMs: num(process.env.RATE_LIMIT_WRITE_WINDOW_MS, 15 * 60 * 1000),
  limit: num(process.env.RATE_LIMIT_WRITE_MAX, 150),
  handler: jsonHandler('Too many requests. Please slow down and try again later.'),
});

module.exports = { generalLimiter, loginLimiter, registerLimiter, writeLimiter };
