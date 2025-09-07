package main

import (
	"log"
	"net/http"
)

func main() {
	// Initialize database
	if err := initDB(); err != nil {
		log.Fatal("Failed to initialize database:", err)
	}

	// Initialize WebSocket hub
	wsHub = newWSHub()
	go wsHub.run()

	// Auth routes
	http.HandleFunc("/api/auth/login", corsMiddleware(handleLogin))
	http.HandleFunc("/api/auth/refresh", corsMiddleware(handleRefreshToken))
	http.HandleFunc("/api/auth/logout", corsMiddleware(authMiddleware(handleLogout)))

	// Protected API routes
	http.HandleFunc("/api/deployments", corsMiddleware(authMiddleware(handleDeployments)))
	http.HandleFunc("/api/deployments/", corsMiddleware(authMiddleware(handleDeployments)))
	http.HandleFunc("/api/repo-configs", corsMiddleware(authMiddleware(handleRepoConfigs)))
	http.HandleFunc("/api/repo-configs/", corsMiddleware(authMiddleware(handleRepoConfigs)))
	http.HandleFunc("/api/repo-zips", corsMiddleware(authMiddleware(handleRepoZips)))

	// WebSocket route
	http.HandleFunc("/ws", handleWebSocket)

	// Serve static files from Vite build
	http.Handle("/", http.FileServer(http.Dir("./dist/")))

	log.Println("Server starting on :8080")

	log.Fatal(http.ListenAndServe(":8080", nil))
}
