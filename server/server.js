const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const http = require('http');
const path = require('path');
const fs = require('fs');
require('dotenv').config();

const { testConnection } = require('./config/db');
const { initSocket } = require('./utils/socket');
const { generalLimiter } = require('./middleware/rateLimit');
const authRoutes = require('./routes/authRoutes');
const userRoutes = require('./routes/userRoutes');
const postRoutes = require('./routes/postRoutes');
const commentRoutes = require('./routes/commentRoutes');
const projectRoutes = require('./routes/projectRoutes');
const uploadRoutes = require('./routes/uploadRoutes');
const notificationRoutes = require('./routes/notificationRoutes');
const messageRoutes = require('./routes/messageRoutes');

const app = express();
const PORT = process.env.PORT || 5000;

// Trust the single nginx reverse-proxy hop (Docker + vite dev proxy) so
// req.ip is the real client IP from X-Forwarded-For. A fixed hop count
// (not `true`) keeps rate limiting accurate and prevents IP spoofing.
app.set('trust proxy', 1);

// Security headers (Helmet defaults). Safe for this API: it serves JSON
// and same-origin images only — no server-rendered pages, so the default
// CSP/CORP policies don't break CORS, Socket.IO polling/websocket, or
// the nginx-proxied /uploads and /socket.io paths.
app.use(helmet());

// Middleware - CORS origins configurable via CORS_ORIGIN (comma-separated) for Docker support
const allowedOrigins = (process.env.CORS_ORIGIN || 'http://localhost:5173').split(',').map((s) => s.trim()).filter(Boolean);
app.use(cors({
  origin: allowedOrigins.length === 1 ? allowedOrigins[0] : allowedOrigins,
  credentials: true
}));
app.use(express.json({ limit: '1mb' }));
// Parse HttpOnly auth cookies (cc_access / cc_refresh) for the cookie flow.
app.use(cookieParser());

// Generous backstop for all API traffic; stricter per-route limiters apply
// on auth and write endpoints (see routes/ + middleware/rateLimit.js).
app.use('/api', generalLimiter);

// Uploaded files — served same-origin (nginx proxies /uploads in Docker).
// Only image extensions are ever written here (see middleware/upload.js);
// express.static does not execute files, and no index listing is enabled.
const uploadsDir = path.join(__dirname, 'uploads');
fs.mkdirSync(path.join(uploadsDir, 'profiles'), { recursive: true });
fs.mkdirSync(path.join(uploadsDir, 'posts'), { recursive: true });
fs.mkdirSync(path.join(uploadsDir, 'projects'), { recursive: true });
app.use('/uploads', express.static(uploadsDir, { maxAge: '7d', index: false }));

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/posts', postRoutes);
app.use('/api/comments', commentRoutes);
app.use('/api/projects', projectRoutes);
app.use('/api/uploads', uploadRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/messages', messageRoutes);

// Health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', message: 'CodeConnects API is running' });
});

// 404 handler
app.use((req, res) => {
  res.status(404).json({ message: 'Route not found.' });
});

// Global error handler
app.use((err, req, res, next) => {
  console.error('Unhandled error:', err);
  res.status(500).json({ message: 'Internal server error.' });
});

// Start server — Socket.IO shares this same HTTP server (no second backend).
async function startServer() {
  await testConnection();
  // Bring pre-existing database volumes up to date (idempotent).
  const { autoMigrate } = require('./config/migrate');
  await autoMigrate();
  const httpServer = http.createServer(app);
  initSocket(httpServer);
  // Realtime message handlers need the message controller after io exists.
  require('./controllers/messageController').registerMessageSocketHandlers();
  httpServer.listen(PORT, () => {
    console.log(`🚀 CodeConnects API running on http://localhost:${PORT}`);
  });
}

startServer();
