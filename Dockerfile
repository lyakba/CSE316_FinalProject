FROM node:22-bookworm-slim AS backend
WORKDIR /app
COPY backend/package*.json ./
RUN npm ci --omit=dev
COPY backend/src ./src
COPY backend/scripts ./scripts
CMD ["node", "src/server.js"]

FROM node:22-bookworm-slim AS frontend
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY *.html vite.config.js ./
COPY src ./src
COPY assets ./assets
CMD ["npm", "run", "dev", "--", "--host", "0.0.0.0", "--strictPort"]
