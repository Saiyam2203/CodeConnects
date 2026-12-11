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
const { parseAllowedOrigins, isAllowedOrigin } = require('./utils/origin');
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

// Trust the reverse-proxy hop(s) so req.ip is the real client IP from
// X-Forwarded-For. A fixed hop count (not `true`) keeps rate limiting accurate
// and prevents IP spoofing. 1 fits nginx/Caddy and most PaaS load balancers;
// raise TRUST_PROXY if you put another proxy (e.g. Cloudflare) in front.
const trustProxy = Number.parseInt(process.env.TRUST_PROXY ?? '', 10);
app.set('trust proxy', Number.isNaN(trustProxy) ? 1 : trustProxy);

// Security headers (Helmet defaults). Safe for this API: it serves JSON and
// images. When the SPA is hosted on a different origin (split hosting), set
// CROSS_ORIGIN_RESOURCES=true so /uploads images can be embedded cross-site.
const crossOriginResources = process.env.CROSS_ORIGIN_RESOURCES === 'true';
app.use(helmet(crossOriginResources
  ? { crossOriginResourcePolicy: { policy: 'cross-origin' } }
  : {}));

// Middleware - CORS origins configurable via CORS_ORIGIN (comma-separated) for Docker support
// Same-host requests (SPA + API on one public URL) are allowed automatically,
// so single-container deploys work without hard-coding the platform's domain.
const allowedOrigins = parseAllowedOrigins(process.env.CORS_ORIGIN || 'http://localhost:5173');
app.use(cors((req, callback) => {
  const allowed = isAllowedOrigin(req.get('origin'), req.get('host'), allowedOrigins);
  callback(null, allowed ? { origin: true, credentials: true } : { origin: false });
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

// Optional: serve the built SPA from this same process. Needed when the whole
// app runs as a single container (Render/Koyeb/Fly, or any host without nginx);
// leave it off when nginx already serves client/dist (docker-compose.prod.yml).
// Default: on in production when a build exists, off in development.
const clientDist = process.env.CLIENT_DIR || path.join(__dirname, '..', 'client', 'dist');
const clientIndex = path.join(clientDist, 'index.html');
const serveClientFlag = process.env.SERVE_CLIENT;
const shouldServeClient = (serveClientFlag
  ? serveClientFlag === 'true'
  : process.env.NODE_ENV === 'production') && fs.existsSync(clientIndex);

if (shouldServeClient) {
  // Hashed Vite assets can be cached hard; index.html must stay fresh so a
  // deploy is picked up immediately.
  app.use('/assets', express.static(path.join(clientDist, 'assets'), {
    maxAge: '1y',
    immutable: true,
    index: false,
  }));
  app.use(express.static(clientDist, { index: false, maxAge: '1h' }));
  // SPA history fallback: real files are served above, everything else is a
  // client-side route. API/uploads/socket paths keep their normal 404s.
  app.get('*', (req, res, next) => {
    if (/^\/(api|uploads|socket\.io)(\/|$)/.test(req.path)) return next();
    res.sendFile(clientIndex, { headers: { 'Cache-Control': 'no-cache' } });
  });
  console.log(`🖼  Serving client build from ${clientDist}`);
}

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
