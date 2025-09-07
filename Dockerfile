# Stage 1: Build React frontend
FROM node:18-alpine AS frontend-builder

WORKDIR /app

# Copy package files
COPY package.json pnpm-lock.yaml ./

# Install pnpm and dependencies
RUN npm install -g pnpm
RUN pnpm install

# Copy source code and build
COPY src/ ./src/
COPY index.html ./
COPY vite.config.ts tsconfig.json tsconfig.node.json ./
COPY tailwind.config.js postcss.config.js ./

RUN pnpm build

# Stage 2: Build Go backend
FROM golang:1.23-alpine AS backend-builder

WORKDIR /app

# Install build dependencies
RUN apk add --no-cache gcc musl-dev sqlite-dev

# Copy Go modules
COPY go.mod go.sum ./
RUN go mod download

# Copy Go source code
COPY *.go ./

# Build the application
RUN CGO_ENABLED=1 GOOS=linux go build -o wpp-control-site

# Stage 3: Final runtime image
FROM alpine:latest

# Install runtime dependencies
RUN apk add --no-cache ca-certificates sqlite

# Create app directory and data directory
WORKDIR /app
RUN mkdir -p /data

# Copy built binary
COPY --from=backend-builder /app/wpp-control-site .

# Copy built frontend
COPY --from=frontend-builder /app/dist ./dist

# Expose port
EXPOSE 8080

# Run the application
CMD ["./wpp-control-site"]