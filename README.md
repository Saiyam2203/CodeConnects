# CodeConnects — Social Platform for Developers

A full-stack developer-focused social networking platform where developers can create profiles, connect with each other, share posts and projects, and engage through likes and comments.

Built with **React**, **Node.js**, **Express**, and **MySQL** — demonstrating real-world full-stack development, relational database design, authentication, REST APIs, and responsive UI.

---

## ✨ Features

- **Authentication** — Register, login, logout with short-lived JWT access cookies + rotating opaque refresh tokens (HttpOnly, SameSite=Lax) and bcrypt password hashing
- **Rate limiting** — Tiered limits (strict login/register, moderate writes, generous global backstop) with HTTP 429 JSON responses; all tunable via env
- **Security headers** — Helmet defaults on the API (behind nginx with correct `trust proxy`)
- **XSS-safe content** — Markdown fully preserved (raw HTML never rendered); outbound link/image URLs allowlisted server- and client-side
- **Paginated lists** — Feed, profiles, projects, users and search return bounded pages with metadata + Load-More UI
- **Developer Profiles** — Bio, skills, GitHub/LinkedIn links, profile images
- **Post Feed** — Create, edit, delete posts with real-time updates
- **Likes & Comments** — Like/unlike posts, add/delete comments
- **Project Showcase** — Share projects with descriptions, tech stacks, GitHub links, and live demos
- **Developer Search** — Find developers by name or skill
- **Follow System** — Follow/unfollow developers, view followers and following
- **Markdown Posts** — Posts, comments and project descriptions support Markdown with syntax-highlighted code blocks (safe: raw HTML is never rendered)
- **Image Uploads** — Upload profile pictures, post images and project images (validated type/size, safe filenames, served same-origin)
- **Real-time Notifications** — Follow/like/comment/message alerts delivered instantly via Socket.IO and persisted in MySQL (bell + unread badge + full page)
- **Direct Messaging** — Private 1:1 chats between connected developers with real-time delivery, unread counts and typing indicator
- **Optimistic UI** — Likes and comments update instantly with rollback on failure; duplicate rapid clicks are ignored
- **Global Toasts + Error Boundary** — Centralized success/error feedback and a friendly fallback for unexpected UI errors
- **Responsive Design** — Desktop, tablet, and mobile layouts with bottom navigation on mobile

---

## 🛠 Tech Stack

| Layer | Technology |
|-------|-----------|
| Frontend | React 18, JavaScript, HTML5, CSS3, React Router 6, Axios, react-markdown, Socket.IO client, react-hot-toast |
| Backend | Node.js, Express.js, RESTful APIs, Socket.IO, Multer (uploads), Helmet, express-rate-limit, cookie-parser |
| Database | MySQL (Relational) — TiDB Cloud Starter in production (MySQL-compatible) |
| Auth | Short-lived JWT access cookie + rotating opaque refresh tokens (HttpOnly), bcrypt |
| Dev Tools | Vite, Nodemon, Concurrently |

---

## 📁 Project Structure

```
CodeConnects/
├── client/                 # React frontend
│   ├── src/
│   │   ├── components/     # Reusable UI components (17+)
│   │   ├── pages/          # Page-level components (9)
│   │   ├── layouts/        # Layout wrappers (ProtectedLayout)
│   │   ├── services/       # API service layer
│   │   ├── context/        # React Context (AuthContext)
│   │   ├── hooks/          # Custom hooks (useAuth)
│   │   ├── utils/          # Utility functions
│   │   ├── App.jsx         # Root component with routing
│   │   └── main.jsx        # Entry point
│   └── package.json
├── server/                 # Express backend
│   ├── controllers/        # Route handlers (auth, user, post, etc.)
│   ├── routes/             # Express route definitions
│   ├── middleware/          # JWT auth middleware
│   ├── config/             # Database connection config
│   ├── server.js           # Express entry point
│   └── package.json
├── database/
│   ├── schema.sql          # MySQL table definitions
│   └── seed.sql            # Sample data
├── scripts/
│   └── export-tidb-sql.js  # Generates import-ready SQL for managed MySQL hosts
├── docs/
│   └── DEPLOYMENT.md       # Hosting guide (TiDB Cloud, Render, Docker, split hosting)
├── Dockerfile              # Single-container build (SPA + API on one origin)
├── docker-compose.prod.yml # Two-container stack: nginx + API, managed database
├── render.yaml             # Render Blueprint (one-click free deploy)
├── Caddyfile               # Automatic HTTPS for the Docker stack
├── .env.example
├── .gitignore
└── README.md
```

---

## 🗄 Database Schema

### Entity Relationship Diagram

```
users (PK: id)
  ├── 1:N → posts (FK: user_id)
  │         ├── 1:N → comments (FK: post_id)
  │         └── M:N → likes (FK: post_id, user_id) [UNIQUE]
  ├── 1:N → projects (FK: user_id)
  ├── 1:N → comments (FK: user_id)
  └── M:N → connections (FK: follower_id, following_id) [UNIQUE, self-referencing]
```

### Tables

| Table | Key Columns | Relationships |
|-------|-------------|---------------|
| `users` | id, name, email, password, bio, skills | Central entity |
| `posts` | id, user_id, content | FK → users (1:N) |
| `projects` | id, user_id, title, technologies | FK → users (1:N) |
| `comments` | id, post_id, user_id, content | FK → posts, users |
| `likes` | id, post_id, user_id | FK → posts, users (UNIQUE pair) |
| `connections` | id, follower_id, following_id | Self-referencing M:N (UNIQUE pair) |
| `posts.image_url` | image path/URL (nullable) | Same-origin `/uploads/...` or http(s) |
| `notifications` | id, user_id (recipient), actor_id, type, post_id, message, is_read | FK → users, posts; source of truth for the bell |
| `conversations` | id, pair_key (UNIQUE), last_message_at | 1:1 chats (participants in join table); pair key prevents duplicates |
| `conversation_participants` | conversation_id, user_id, last_read_at | UNIQUE pair; FK → conversations, users |
| `messages` | id, conversation_id, sender_id, content, is_read | FK → conversations, users |
| `refresh_tokens` | id, user_id, token_hash (SHA-256, UNIQUE), expires_at, revoked_at | FK → users; only hashes stored, never raw tokens |

### DBMS Concepts Demonstrated

- **Primary Keys** — Auto-increment IDs on every table
- **Foreign Keys** — Referential integrity with ON DELETE CASCADE
- **UNIQUE Constraints** — Prevent duplicate likes and follows
- **CHECK Constraints** — Prevent self-following
- **Indexes** — On email, user_id, post_id, created_at for query optimization
- **Normalization** — 3NF, no redundant data storage
- **JOIN Queries** — Posts with user info, comments with authors, connections with user details
- **Aggregate Subqueries** — Like counts, comment counts, follower/following counts

---

## 🔌 API Endpoints

### Authentication (cookie session — no tokens in bodies or localStorage)
| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| POST | `/api/auth/register` | No | Register; sets `cc_access` (15 min JWT) + `cc_refresh` (7 day opaque) HttpOnly cookies |
| POST | `/api/auth/login` | No | Login; sets the same cookies |
| POST | `/api/auth/refresh` | Cookie | Rotate refresh token, re-issue cookies (reuse of a revoked token revokes all sessions) |
| POST | `/api/auth/logout` | Cookie | Revoke refresh token, clear cookies |
| GET | `/api/auth/me` | Yes | Get current user |

Login/register are rate-limited (10 failed logins / 15 min, 10 registrations / hour per IP → HTTP 429).

### Users
| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| GET | `/api/users?page=&limit=` | Yes | List users (paginated, default 10/page, max 50) |
| GET | `/api/users/search?q=&page=&limit=` | Yes | Search users by name/skill (paginated) |
| GET | `/api/users/:id` | Yes | Get user profile |
| PUT | `/api/users/:id` | Yes | Update own profile (link fields must be http(s)) |

### Posts
| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| GET | `/api/posts?page=&limit=` | Yes | Get feed (paginated; deterministic `created_at DESC, id DESC` order) |
| GET | `/api/posts/user/:userId?page=&limit=` | Yes | Get user's posts (paginated) |
| POST | `/api/posts` | Yes | Create post |
| PUT | `/api/posts/:id` | Yes | Update own post |
| DELETE | `/api/posts/:id` | Yes | Delete own post |

Paginated list responses keep their array key and add a `pagination` envelope:
`{ "posts": [...], "pagination": { "page": 1, "limit": 10, "total": 125, "totalPages": 13, "hasNextPage": true, "hasPreviousPage": false } }`

### Likes
| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| POST | `/api/posts/:id/like` | Yes | Like a post |
| DELETE | `/api/posts/:id/like` | Yes | Unlike a post |

### Comments
| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| GET | `/api/posts/:id/comments` | Yes | Get post comments |
| POST | `/api/posts/:id/comments` | Yes | Add comment |
| DELETE | `/api/comments/:id` | Yes | Delete own comment |

### Projects
| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| GET | `/api/projects?page=&limit=` | Yes | Get all projects (paginated) |
| GET | `/api/projects/user/:userId?page=&limit=` | Yes | Get user's projects (paginated) |
| POST | `/api/projects` | Yes | Create project (link fields must be http(s)) |
| PUT | `/api/projects/:id` | Yes | Update own project |
| DELETE | `/api/projects/:id` | Yes | Delete own project |

### Connections
| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| POST | `/api/users/:id/connect` | Yes | Follow user |
| DELETE | `/api/users/:id/connect` | Yes | Unfollow user |
| GET | `/api/users/:id/connections` | Yes | Get followers & following |

### Uploads (multipart `image` field; JPG/PNG/GIF/WebP, max 5 MB)
| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| POST | `/api/uploads/:type` | Yes | Upload image (`:type` = `profiles`, `posts`, `projects`); returns `{ url }` |

### Notifications (Socket.IO `notification:new` for realtime)
| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| GET | `/api/notifications?limit=&before=` | Yes | List own notifications (newest first) |
| GET | `/api/notifications/unread-count` | Yes | Unread badge count |
| PUT | `/api/notifications/:id/read` | Yes | Mark own notification as read |
| PUT | `/api/notifications/read-all` | Yes | Mark all as read |

### Messages (Socket.IO `message:new` / `message:typing` for realtime)
| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| GET | `/api/messages/conversations` | Yes | Inbox with last message + unread counts |
| POST | `/api/messages/conversations` | Yes | Get/create 1:1 conversation `{ userId }` (requires a follow connection) |
| GET | `/api/messages/conversations/:id/messages` | Yes | Messages (participant only) |
| POST | `/api/messages/conversations/:id/messages` | Yes | Send message `{ content }` (max 2000 chars; sender from JWT) |
| PUT | `/api/messages/conversations/:id/read` | Yes | Mark conversation as read |
| GET | `/api/messages/unread-count` | Yes | Total unread message count |

### Realtime (Socket.IO)
- Browser clients connect with `io({ withCredentials: true })` — the HttpOnly `cc_access` cookie authenticates the handshake, so no JWT is exposed to JavaScript. Each user joins a private `user:<id>` room.
- Events pushed by the server: `notification:new`, `message:new`, `message:typing`.

### Rate limiting (all env-tunable, see `.env.example`)
| Scope | Default | Notes |
|-------|---------|-------|
| Global `/api` backstop | 600 req / 15 min / IP | Normal SPA use stays far below |
| Login | 10 *failed* attempts / 15 min / IP | Successes don't count (`skipSuccessfulRequests`) |
| Register | 10 attempts / hour / IP | Blocks mass account creation |
| Writes (posts, comments, projects, messages, follows, uploads) | 150 / 15 min / IP | Chatty-but-legit use fits; spam bursts don't |

---

## 🚀 Installation & Setup

### Prerequisites

- **Node.js** v20+ (v22 LTS recommended)
- **MySQL** 8.0+
- **npm** v9+

### 1. Clone the Repository

```bash
git clone https://github.com/your-username/codeconnects.git
cd codeconnects
```

### 2. MySQL Database Setup

Open MySQL shell or MySQL Workbench and run:

```sql
source database/schema.sql;
source database/seed.sql;
```

Or using the command line:

```bash
mysql -u root -p < database/schema.sql
mysql -u root -p < database/seed.sql
```

### 3. Configure Environment Variables

Create `server/.env` file (use `.env.example` as reference):

```
DB_HOST=localhost
DB_PORT=3306
DB_USER=root
DB_PASSWORD=your_mysql_password
DB_NAME=codeconnects
JWT_SECRET=your_secret_key_here
PORT=5000
# Managed MySQL (TiDB Cloud, Azure, RDS): DB_PORT=4000, DB_SSL=true
# Optional: ACCESS_TOKEN_TTL_MIN=15, REFRESH_TOKEN_TTL_DAYS=7,
# COOKIE_SECURE / COOKIE_SAMESITE, rate limits, pool tuning — see .env.example
```

> Production uses the `.env` next to `docker-compose.prod.yml`. See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

### 4. Install Dependencies

```bash
# Install all dependencies (root + client + server)
npm run install:all
```

Or install individually:

```bash
cd server && npm install
cd ../client && npm install
cd .. && npm install
```

### 5. Start the Application

```bash
# Start both frontend and backend
npm run dev
```

Or start individually:

```bash
# Terminal 1 — Backend
cd server && npm run dev

# Terminal 2 — Frontend
cd client && npm run dev
```

- **Frontend**: http://localhost:5173
- **Backend API**: http://localhost:5000

---

### 🐳 Run with Docker (recommended)

No local Node.js/MySQL needed. Builds `client` (nginx), `server` (node), and `db` (MySQL 8 with schema + seed auto-loaded).

```bash
# Start everything
docker compose up --build -d

# Watch backend wait for MySQL, then go live
docker logs -f codeconnects-server
```

- **Frontend**: http://localhost:5173 (nginx serves the build, proxies `/api/*` to backend)
- **Backend API**: http://localhost:5000/api/health
- **Seed logins**: e.g. `alex@codeconnects.dev` / `Password123!`

```bash
# Stop / reset
docker compose down            # keep DB data
docker compose down -v         # wipe DB data (reseeds on next up)
```

Override defaults (`DB_PASSWORD`, `DB_NAME`, `JWT_SECRET`) via a `.env` file next to `docker-compose.yml` — see `.env.example`.

---

## ☁️ Deployment (production)

Full walkthrough: **[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)** — TiDB Cloud setup, schema import, HTTPS, split hosting, and a troubleshooting table.

The database always lives outside the app (TiDB Cloud Starter). The app itself has two packaging options:

| Option | Command | Notes |
|---|---|---|
| **Single container** (Render, Koyeb, Fly, `docker run`) | `docker build -t codeconnects .` | Express also serves the Vite build, so one URL covers UI, API, uploads and Socket.IO. One-click version: push to GitHub and use `render.yaml`. |
| **Docker Compose** (VPS) | `docker compose -f docker-compose.prod.yml up -d --build` | nginx serves the SPA and proxies `/api`, `/uploads`, `/socket.io`; uploads get a named volume. Run the `Caddyfile` in front for HTTPS. |

```bash
# 1. Copy env template and fill in DB_HOST/DB_PORT=4000/DB_USER/DB_PASSWORD/DB_SSL=true,
#    JWT_SECRET (CORS_ORIGIN only matters for split hosting)
cp .env.example .env

# 2. Generate import-ready SQL (strips CREATE DATABASE/USE) and run it in the
#    TiDB SQL editor against the `codeconnects` database
npm run db:export-tidb
```

`docker-compose.prod.yml` deliberately has **no `db` service** — the database is managed. Both options keep the SPA and API on one origin so the HttpOnly auth cookies stay `SameSite=Lax` and `/socket.io` works without cross-site configuration.

> **Hosting the API:** use a long-lived process (VPS, Render, Railway, Fly.io). Serverless functions cannot hold the Socket.IO connections used for notifications and messaging.

---

## 📸 Screenshots

### Landing & Authentication

<p align="center">
  <img src="docs/screenshots/01-landing.png" width="48%" alt="CodeConnects Landing Page">
  <img src="docs/screenshots/02-login.png" width="48%" alt="CodeConnects Login Page">
</p>

### Feed & Projects

<p align="center">
  <img src="docs/screenshots/03-feed.png" width="48%" alt="CodeConnects Feed">
  <img src="docs/screenshots/04-projects-all.png" width="48%" alt="CodeConnects Projects">
</p>

<p align="center">
  <img src="docs/screenshots/05-projects-my.png" width="48%" alt="CodeConnects My Projects">
  <img src="docs/screenshots/06-search.png" width="48%" alt="CodeConnects Search">
</p>

### Connections & Profile

<p align="center">
  <img src="docs/screenshots/07-connections-following.png" width="48%" alt="CodeConnects Following">
  <img src="docs/screenshots/08-connections-followers.png" width="48%" alt="CodeConnects Followers">
</p>

<p align="center">
  <img src="docs/screenshots/09-profile.png" width="60%" alt="CodeConnects Profile">
</p>

---

## 🔑 Sample Login Credentials

All seed users share the same password: `Password123!`

| Name | Email |
|------|-------|
| Alex Rivera | alex@codeconnects.dev |
| Samantha Chen | samantha@codeconnects.dev |
| Marcus Johnson | marcus@codeconnects.dev |
| Priya Patel | priya@codeconnects.dev |
| Jordan Williams | jordan@codeconnects.dev |

---

## 📱 Responsive Design

- **Desktop** — 3-column layout with sidebars
- **Tablet** — 2-column layout (right sidebar hidden)
- **Mobile** — Single column with bottom navigation bar

---

## 🔒 Security

- Passwords hashed with **bcrypt** (10 salt rounds)
- **Cookie sessions**: 15-min JWT access cookie + 7-day rotating opaque refresh tokens (HttpOnly, SameSite=Lax, Secure in production); only SHA-256 hashes stored; reuse of a revoked token revokes all sessions; logout revokes server-side
- **Helmet** security headers on the API; `trust proxy: 1` for the single nginx hop so rate limits key on the real client IP
- **Tiered rate limiting** with HTTP 429 JSON responses (strict auth, moderate writes, generous global backstop)
- **XSS-safe content**: Markdown preserved with raw HTML never rendered; `javascript:`/`data:` URLs blocked in links and images (server + client allowlists); profile/project link fields accept http(s) only
- **Bounded queries**: paginated lists (`page`/`limit`, max 50) via SQL `LIMIT`/`OFFSET` with deterministic ordering and a composite feed index
- Protected API routes via auth middleware (identity always derived from the verified token)
- **Parameterized queries** to prevent SQL injection
- Passwords and tokens never exposed in API responses; no tokens in localStorage, logs, or URLs
- Environment variables for secrets
- CORS configured for frontend origin only (credentials enabled for cookies)

---

## 🛣 Future Improvements

- Image upload support (profile pictures, post images)
- Real-time notifications using WebSockets
- Direct messaging between developers
- Post hashtags and filtering
- Pagination for feed and search results
- Email verification on registration
- Password reset functionality
- Admin dashboard
- Unit and integration tests

---

## 📝 Technical Concepts Demonstrated

This project demonstrates practical knowledge of:

1. **React** — Component architecture, hooks, Context API, React Router
2. **JavaScript** — ES6+, async/await, destructuring, modules
3. **HTML5** — Semantic elements, forms, accessibility attributes
4. **CSS3** — Custom properties, Flexbox, Grid, media queries, animations
5. **MySQL** — Relational schema, JOINs, constraints, indexing
6. **DBMS** — Normalization, ERD, 1:N/M:N relationships, ACID properties
7. **REST APIs** — CRUD operations, HTTP methods, status codes
8. **Authentication** — JWT, bcrypt, protected routes, middleware
9. **Responsive Design** — Mobile-first, breakpoints, adaptive navigation
10. **Clean Architecture** — MVC pattern, separation of concerns, service layer

---

## 📄 License

MIT
