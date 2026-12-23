# Use Node 20 for better-sqlite3 compatibility
FROM node:20.18.0-alpine AS builder

WORKDIR /app

# Copy pairing package files
COPY package.pairing.json package.json
COPY package-lock.json* ./

# Install only pairing dependencies
RUN npm ci --omit=dev --legacy-peer-deps

# Production stage
FROM node:20.18.0-alpine

WORKDIR /app

# Copy built dependencies
COPY --from=builder /app/node_modules ./node_modules

# Copy pairing server files
COPY server.js ./
COPY public ./public

EXPOSE 5000

CMD ["node", "server.js"]
