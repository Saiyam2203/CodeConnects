# Single-container production build: Vite SPA + Express API + Socket.IO on one
# origin. Use this for hosts that expect one web service (Render, Koyeb, Fly,
# a bare VPS with `docker run`, ...).
#
#   docker build -t codeconnects .
#   docker run -p 8080:5000 --env-file .env codeconnects
#
# For the two-container stack (nginx + API) use docker-compose.prod.yml instead.
# Build context is the repository root (see .dockerignore).

# ---- 1. Build the React SPA ----
FROM node:22-alpine AS client
WORKDIR /app/client
COPY client/package.json client/package-lock.json ./
RUN npm ci
COPY client/ ./
# Same-origin build: the SPA calls relative /api and /socket.io.
ARG VITE_API_URL=/api
ARG VITE_SOCKET_URL=
ENV VITE_API_URL=$VITE_API_URL \
    VITE_SOCKET_URL=$VITE_SOCKET_URL
RUN npm run build

# ---- 2. Runtime: API + SPA ----
FROM node:22-alpine AS runtime
ENV NODE_ENV=production \
    PORT=5000 \
    SERVE_CLIENT=true \
    CLIENT_DIR=/app/client/dist
WORKDIR /app/server

COPY server/package.json server/package-lock.json ./
RUN npm ci --omit=dev

COPY server/ ./
COPY --from=client /app/client/dist /app/client/dist

# Uploaded images live here; mount a volume (or Object Storage) to persist them.
RUN mkdir -p /app/server/uploads/profiles /app/server/uploads/posts \
      /app/server/uploads/projects \
 && chown -R node:node /app

USER node
EXPOSE 5000

# Platforms override this with their own health check (GET /api/health).
CMD ["node", "server.js"]
