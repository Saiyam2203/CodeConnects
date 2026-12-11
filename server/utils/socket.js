const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');
const { ACCESS_COOKIE } = require('./cookies');
const { parseAllowedOrigins, isAllowedOrigin } = require('./origin');

let io = null;

/** Extract the HttpOnly access cookie from the handshake headers. */
function tokenFromCookieHeader(cookieHeader) {
  if (!cookieHeader) return null;
  const parts = String(cookieHeader).split(';');
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    if (part.slice(0, idx).trim() === ACCESS_COOKIE) {
      try {
        return decodeURIComponent(part.slice(idx + 1).trim()) || null;
      } catch {
        return null;
      }
    }
  }
  return null;
}

/**
 * Initialize Socket.IO on top of the existing Express HTTP server.
 * No second backend server is created.
 *
 * Auth: the browser automatically sends the HttpOnly `cc_access` cookie
 * with the handshake (same-origin via nginx/vite proxy), so no JWT is
 * exposed to frontend JavaScript. A handshake `auth: { token }` is still
 * accepted as a fallback for non-browser clients.
 * Each authenticated socket joins a private room `user:<id>` so a user
 * only ever receives their own events. No private data is broadcast.
 */
function initSocket(httpServer) {
  const corsOrigin = parseAllowedOrigins(process.env.CORS_ORIGIN || 'http://localhost:5173');
  io = new Server(httpServer, {
    cors: {
      origin: corsOrigin.length === 1 ? corsOrigin[0] : corsOrigin,
      credentials: true,
    },
    // Same check as the HTTP CORS middleware: allowlisted origins plus any
    // request that arrived on its own host (SPA + API sharing one URL).
    allowRequest: (req, callback) => {
      callback(null, isAllowedOrigin(req.headers.origin, req.headers.host, corsOrigin));
    },
    // Works behind nginx (polling fallback + websocket upgrade).
    transports: ['polling', 'websocket'],
  });

  io.use((socket, next) => {
    try {
      const token =
        tokenFromCookieHeader(socket.handshake.headers?.cookie) ||
        socket.handshake.auth?.token;
      if (!token) return next(new Error('Authentication required.'));
      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      socket.userId = decoded.id;
      next();
    } catch (err) {
      next(new Error('Invalid or expired token.'));
    }
  });

  io.on('connection', (socket) => {
    const room = `user:${socket.userId}`;
    socket.join(room);

    socket.on('disconnect', () => {
      // socket.io removes room membership automatically; nothing to clean.
    });
  });

  return io;
}

function getIO() {
  return io;
}

/** Deliver a realtime event to one user (all their connected devices). */
function emitToUser(userId, event, payload) {
  try {
    io?.to(`user:${userId}`).emit(event, payload);
  } catch (err) {
    console.error('emitToUser error:', err.message);
  }
}

module.exports = { initSocket, getIO, emitToUser, tokenFromCookieHeader };
