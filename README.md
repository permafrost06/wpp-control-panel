# WPP Deployer Control Site

A clean, modern control panel for managing wpp-deployer CI/CD service built with **Go standard library** and **Vite + React**.

## ✨ Architecture

**Backend (Go std lib only):**
- HTTP server using `net/http`
- JWT authentication with `crypto` packages
- SQLite database with `database/sql`
- WebSocket real-time updates
- Zero external dependencies (except JWT & SQLite drivers)

**Frontend (Vite + React):**
- ⚡ **Vite** for blazing fast development
- 📦 **pnpm** for efficient package management  
- 🎨 **shadcn/ui** + **Tailwind CSS** for modern UI
- 🔗 **WebSocket** for real-time updates
- 📱 **Responsive** design

## 🚀 Quick Start

### Prerequisites
- Go 1.21+
- Node.js 18+ 
- pnpm
- Existing `~/.wpp-deployer/deployments.db`

### Setup

1. **Set Environment Variables:**
   ```bash
   export JWT_SECRET="your-secure-jwt-secret-key-here-at-least-32-characters-long"
   ```

2. **Create Admin Account:**
   ```bash
   # The system does not create default accounts
   # You must manually create an admin account in the database
   ```

3. **Development:**

   **Terminal 1 - Backend:**
   ```bash
   go run .
   ```

   **Terminal 2 - Frontend:**
   ```bash
   pnpm dev
   ```

   **Access:** http://localhost:5173

## 📁 Project Structure

```
control-site/
├── main.go                 # HTTP server
├── auth.go                 # JWT authentication
├── db.go                   # SQLite operations
├── handlers.go             # API endpoints  
├── models.go               # Data structures
├── websocket.go            # Real-time updates
├── go.mod                  # Go dependencies
├── package.json            # pnpm configuration
├── vite.config.ts          # Vite config
├── tailwind.config.js      # Tailwind CSS
├── src/                    # React source
│   ├── App.tsx
│   ├── pages/
│   ├── components/ui/
│   └── lib/
└── dist/                   # Production build
```

## 🔧 Features

- ✅ **Authentication** - JWT with refresh tokens
- ✅ **Dashboard** - Real-time stats and overview
- ✅ **Deployments** - CRUD operations via REST API
- ✅ **Repository Configs** - Manage custom scripts & WP-CLI commands
- ✅ **WebSocket** - Live updates across all clients
- ✅ **Responsive** - Works on desktop, tablet, and mobile
- 🚧 **Management Pages** - Detailed forms and tables (coming soon)

## 🛠️ Development Notes

### Backend Ports
- **8080** - Go HTTP server
- API: `http://localhost:8080/api/*`
- WebSocket: `ws://localhost:8080/ws`

### Frontend Ports
- **5173** - Vite dev server (proxies API to :8080)

### Database
Uses existing `~/.wpp-deployer/deployments.db` with additional `users` table for authentication.

## 🏗️ Production Deployment

```bash
# Build frontend
pnpm build

# Build backend  
go build -o wpp-control-site .

# Run single binary (serves both API and static files)
./wpp-control-site
```

Frontend build files are served from `/dist/` at the root URL.

## 🎯 Why This Architecture?

**Clean & Simple:**
- Flat directory structure eliminates navigation complexity
- Go std lib reduces dependencies and improves reliability
- Vite provides modern development experience without CRA bloat
- pnpm offers faster installs and better disk efficiency

**Performance:**
- Go std lib HTTP server is extremely fast
- Vite dev server with HMR for instant updates  
- Minimal JavaScript bundle size
- Efficient WebSocket implementation

**Maintainability:**
- Everything visible at project root
- Standard Go patterns and practices
- Modern React with TypeScript
- shadcn/ui for consistent components

This architecture strikes the perfect balance between simplicity, performance, and developer experience!