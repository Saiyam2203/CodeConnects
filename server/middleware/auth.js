const jwt = require('jsonwebtoken');

const { ACCESS_COOKIE } = require('../utils/cookies');

/**
 * Authentication Middleware
 * Verifies the short-lived access JWT, read from the HttpOnly `cc_access`
 * cookie first (primary flow). A Bearer token in the Authorization header
 * is still accepted as a fallback so non-browser API clients keep working.
 * Attaches the decoded user payload to req.user if valid. The user id is
 * always derived from the verified token — never from client input.
 */
const auth = (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    const token =
      req.cookies?.[ACCESS_COOKIE] ||
      (authHeader && authHeader.startsWith('Bearer ') ? authHeader.split(' ')[1] : null);

    if (!token) {
      return res.status(401).json({ message: 'Access denied. No token provided.' });
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    // Attach user id to request for use in route handlers
    req.user = { id: decoded.id };
    next();
  } catch (error) {
    if (error.name === 'TokenExpiredError') {
      return res.status(401).json({ message: 'Session expired. Please login again.' });
    }
    return res.status(401).json({ message: 'Invalid token.' });
  }
};

module.exports = auth;
