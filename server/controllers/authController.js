const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { pool } = require('../config/db');
const {
  ACCESS_COOKIE,
  REFRESH_COOKIE,
  accessTtlMs,
  accessCookieOptions,
  refreshCookieOptions,
  clearCookieOptions,
} = require('../utils/cookies');
const {
  issueRefreshToken,
  rotateRefreshToken,
  revokeRefreshToken,
} = require('../utils/refreshTokens');

/** Short-lived access JWT (never exposed to JS — HttpOnly cookie only). */
function signAccessToken(userId) {
  const minutes = Math.max(1, Number(process.env.ACCESS_TOKEN_TTL_MIN) || 15);
  return jwt.sign({ id: userId }, process.env.JWT_SECRET, { expiresIn: `${minutes}m` });
}

async function setAuthCookies(res, userId) {
  const { token: refreshToken } = await issueRefreshToken(userId);
  // maxAge keeps the cookie lifetime aligned with the token lifetime.
  res.cookie(ACCESS_COOKIE, signAccessToken(userId), { ...accessCookieOptions(), maxAge: accessTtlMs() });
  res.cookie(REFRESH_COOKIE, refreshToken, refreshCookieOptions());
}

function clearAuthCookies(res) {
  res.clearCookie(ACCESS_COOKIE, clearCookieOptions());
  res.clearCookie(REFRESH_COOKIE, clearCookieOptions());
}

/**
 * Register a new user
 * POST /api/auth/register
 */
const register = async (req, res) => {
  try {
    const { name, email, password, confirmPassword } = req.body;

    // Input validation
    if (!name || !email || !password || !confirmPassword) {
      return res.status(400).json({ message: 'All fields are required.' });
    }

    if (password.length < 6) {
      return res.status(400).json({ message: 'Password must be at least 6 characters.' });
    }

    if (password !== confirmPassword) {
      return res.status(400).json({ message: 'Passwords do not match.' });
    }

    // Email format validation
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      return res.status(400).json({ message: 'Please enter a valid email address.' });
    }

    // Check if user already exists
    const [existingUsers] = await pool.query(
      'SELECT id FROM users WHERE email = ?',
      [email]
    );

    if (existingUsers.length > 0) {
      return res.status(400).json({ message: 'An account with this email already exists.' });
    }

    // Hash password with bcrypt (10 salt rounds)
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    // Insert new user — parameterized query prevents SQL injection
    const [result] = await pool.query(
      'INSERT INTO users (name, email, password) VALUES (?, ?, ?)',
      [name, email, hashedPassword]
    );

    // Fetch the created user (without password)
    const [users] = await pool.query(
      'SELECT id, name, email, bio, profile_image, skills, github_url, linkedin_url, created_at FROM users WHERE id = ?',
      [result.insertId]
    );

    // Session via HttpOnly cookies — no token is ever returned in the body.
    await setAuthCookies(res, result.insertId);

    res.status(201).json({
      message: 'Registration successful.',
      user: users[0]
    });
  } catch (error) {
    console.error('Register error:', error);
    res.status(500).json({ message: 'Server error. Please try again later.' });
  }
};

/**
 * Login user
 * POST /api/auth/login
 */
const login = async (req, res) => {
  try {
    const { email, password } = req.body;

    // Input validation
    if (!email || !password) {
      return res.status(400).json({ message: 'Email and password are required.' });
    }

    // Find user by email
    const [users] = await pool.query(
      'SELECT * FROM users WHERE email = ?',
      [email]
    );

    if (users.length === 0) {
      return res.status(401).json({ message: 'Invalid email or password.' });
    }

    const user = users[0];

    // Compare password with hashed password
    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res.status(401).json({ message: 'Invalid email or password.' });
    }

    // Return user data without password
    const { password: _, ...userWithoutPassword } = user;

    // Session via HttpOnly cookies — no token is ever returned in the body.
    await setAuthCookies(res, user.id);

    res.json({
      message: 'Login successful.',
      user: userWithoutPassword
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ message: 'Server error. Please try again later.' });
  }
};

/**
 * Get current authenticated user
 * GET /api/auth/me
 */
const getMe = async (req, res) => {
  try {
    const [users] = await pool.query(
      'SELECT id, name, email, bio, profile_image, skills, github_url, linkedin_url, created_at FROM users WHERE id = ?',
      [req.user.id]
    );

    if (users.length === 0) {
      return res.status(404).json({ message: 'User not found.' });
    }

    res.json({ user: users[0] });
  } catch (error) {
    console.error('GetMe error:', error);
    res.status(500).json({ message: 'Server error. Please try again later.' });
  }
};

/**
 * Rotate the refresh token and re-issue the session cookies.
 * POST /api/auth/refresh
 */
const refresh = async (req, res) => {
  try {
    const { userId, token } = await rotateRefreshToken(req.cookies?.[REFRESH_COOKIE]);
    res.cookie(ACCESS_COOKIE, signAccessToken(userId), { ...accessCookieOptions(), maxAge: accessTtlMs() });
    res.cookie(REFRESH_COOKIE, token, refreshCookieOptions());
    res.json({ message: 'Session refreshed.' });
  } catch (error) {
    // Drop stale cookies so the client stops retrying with dead tokens.
    clearAuthCookies(res);
    res.status(error.status || 500).json({ message: error.message || 'Server error. Please try again later.' });
  }
};

/**
 * Revoke the refresh token and clear session cookies.
 * POST /api/auth/logout
 */
const logout = async (req, res) => {
  try {
    await revokeRefreshToken(req.cookies?.[REFRESH_COOKIE]);
  } catch (error) {
    console.error('Logout error:', error);
  }
  clearAuthCookies(res);
  res.json({ message: 'Logged out.' });
};

module.exports = { register, login, getMe, refresh, logout };
