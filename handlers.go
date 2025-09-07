package main

import (
	"database/sql"
	"encoding/json"
	"net/http"
	"strconv"
	"strings"
)

func corsMiddleware(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Access-Control-Allow-Origin", "*")
		w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
		w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Authorization")

		if r.Method == "OPTIONS" {
			w.WriteHeader(http.StatusOK)
			return
		}

		next(w, r)
	}
}

func authMiddleware(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		authHeader := r.Header.Get("Authorization")
		if authHeader == "" {
			http.Error(w, `{"error":"Authorization header required"}`, http.StatusUnauthorized)
			return
		}

		tokenString := strings.TrimPrefix(authHeader, "Bearer ")
		if tokenString == authHeader {
			http.Error(w, `{"error":"Bearer token required"}`, http.StatusUnauthorized)
			return
		}

		claims, err := validateToken(tokenString)
		if err != nil {
			http.Error(w, `{"error":"Invalid token"}`, http.StatusUnauthorized)
			return
		}

		r.Header.Set("X-User-ID", strconv.Itoa(claims.UserID))
		r.Header.Set("X-Username", claims.Username)
		r.Header.Set("X-Role", claims.Role)

		next(w, r)
	}
}

func handleLogin(w http.ResponseWriter, r *http.Request) {
	if r.Method != "POST" {
		http.Error(w, `{"error":"Method not allowed"}`, http.StatusMethodNotAllowed)
		return
	}

	var req LoginRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, `{"error":"Invalid JSON"}`, http.StatusBadRequest)
		return
	}

	user, err := getUserByUsername(req.Username)
	if err != nil {
		http.Error(w, `{"error":"Invalid credentials"}`, http.StatusUnauthorized)
		return
	}

	if !checkPassword(req.Password, user.PasswordHash) {
		http.Error(w, `{"error":"Invalid credentials"}`, http.StatusUnauthorized)
		return
	}

	accessToken, refreshToken, err := generateTokens(user)
	if err != nil {
		http.Error(w, `{"error":"Failed to generate tokens"}`, http.StatusInternalServerError)
		return
	}

	response := LoginResponse{
		Token:        accessToken,
		RefreshToken: refreshToken,
		User:         *user,
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(response)
}

func handleRefreshToken(w http.ResponseWriter, r *http.Request) {
	if r.Method != "POST" {
		http.Error(w, `{"error":"Method not allowed"}`, http.StatusMethodNotAllowed)
		return
	}

	var req struct {
		RefreshToken string `json:"refresh_token"`
	}

	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, `{"error":"Invalid JSON"}`, http.StatusBadRequest)
		return
	}

	claims, err := validateToken(req.RefreshToken)
	if err != nil {
		http.Error(w, `{"error":"Invalid refresh token"}`, http.StatusUnauthorized)
		return
	}

	user, err := getUserByID(claims.UserID)
	if err != nil {
		http.Error(w, `{"error":"User not found"}`, http.StatusUnauthorized)
		return
	}

	accessToken, refreshToken, err := generateTokens(user)
	if err != nil {
		http.Error(w, `{"error":"Failed to generate tokens"}`, http.StatusInternalServerError)
		return
	}

	response := LoginResponse{
		Token:        accessToken,
		RefreshToken: refreshToken,
		User:         *user,
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(response)
}

func handleLogout(w http.ResponseWriter, r *http.Request) {
	if r.Method != "DELETE" {
		http.Error(w, `{"error":"Method not allowed"}`, http.StatusMethodNotAllowed)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	w.Write([]byte(`{"message":"Logged out successfully"}`))
}

func handleDeployments(w http.ResponseWriter, r *http.Request) {
	switch r.Method {
	case "GET":
		getDeployments(w, r)
	case "POST":
		createDeployment(w, r)
	case "PUT":
		updateDeployment(w, r)
	case "DELETE":
		deleteDeployment(w, r)
	default:
		http.Error(w, `{"error":"Method not allowed"}`, http.StatusMethodNotAllowed)
	}
}

func getDeployments(w http.ResponseWriter, r *http.Request) {
	rows, err := db.Query(`
		SELECT id, repo, branch, sitename, created_at 
		FROM deployments 
		ORDER BY created_at DESC
	`)
	if err != nil {
		http.Error(w, `{"error":"Failed to fetch deployments"}`, http.StatusInternalServerError)
		return
	}
	defer rows.Close()

	var deployments []Deployment
	for rows.Next() {
		var d Deployment
		err := rows.Scan(&d.ID, &d.Repo, &d.Branch, &d.Sitename, &d.CreatedAt)
		if err != nil {
			http.Error(w, `{"error":"Failed to scan deployment"}`, http.StatusInternalServerError)
			return
		}
		deployments = append(deployments, d)
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(deployments)
}

func createDeployment(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Repo     string `json:"repo"`
		Branch   string `json:"branch"`
		Sitename string `json:"sitename"`
	}

	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, `{"error":"Invalid JSON"}`, http.StatusBadRequest)
		return
	}

	if req.Repo == "" || req.Branch == "" || req.Sitename == "" {
		http.Error(w, `{"error":"Missing required fields"}`, http.StatusBadRequest)
		return
	}

	result, err := db.Exec(`
		INSERT INTO deployments (repo, branch, sitename) 
		VALUES (?, ?, ?)
	`, req.Repo, req.Branch, req.Sitename)

	if err != nil {
		http.Error(w, `{"error":"Failed to create deployment"}`, http.StatusInternalServerError)
		return
	}

	id, err := result.LastInsertId()
	if err != nil {
		http.Error(w, `{"error":"Failed to get deployment ID"}`, http.StatusInternalServerError)
		return
	}

	var deployment Deployment
	err = db.QueryRow(`
		SELECT id, repo, branch, sitename, created_at 
		FROM deployments WHERE id = ?
	`, id).Scan(&deployment.ID, &deployment.Repo, &deployment.Branch, &deployment.Sitename, &deployment.CreatedAt)

	if err != nil {
		http.Error(w, `{"error":"Failed to fetch created deployment"}`, http.StatusInternalServerError)
		return
	}

	wsHub.broadcastMessage("deployment_created", deployment)

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusCreated)
	json.NewEncoder(w).Encode(deployment)
}

func updateDeployment(w http.ResponseWriter, r *http.Request) {
	// Extract ID from URL path
	path := strings.TrimPrefix(r.URL.Path, "/api/deployments/")
	id, err := strconv.Atoi(path)
	if err != nil {
		http.Error(w, `{"error":"Invalid deployment ID"}`, http.StatusBadRequest)
		return
	}

	var req struct {
		Repo     string `json:"repo"`
		Branch   string `json:"branch"`
		Sitename string `json:"sitename"`
	}

	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, `{"error":"Invalid JSON"}`, http.StatusBadRequest)
		return
	}

	_, err = db.Exec(`
		UPDATE deployments 
		SET repo = ?, branch = ?, sitename = ? 
		WHERE id = ?
	`, req.Repo, req.Branch, req.Sitename, id)

	if err != nil {
		http.Error(w, `{"error":"Failed to update deployment"}`, http.StatusInternalServerError)
		return
	}

	var deployment Deployment
	err = db.QueryRow(`
		SELECT id, repo, branch, sitename, created_at 
		FROM deployments WHERE id = ?
	`, id).Scan(&deployment.ID, &deployment.Repo, &deployment.Branch, &deployment.Sitename, &deployment.CreatedAt)

	if err != nil {
		http.Error(w, `{"error":"Failed to fetch updated deployment"}`, http.StatusInternalServerError)
		return
	}

	wsHub.broadcastMessage("deployment_updated", deployment)

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(deployment)
}

func deleteDeployment(w http.ResponseWriter, r *http.Request) {
	path := strings.TrimPrefix(r.URL.Path, "/api/deployments/")
	id, err := strconv.Atoi(path)
	if err != nil {
		http.Error(w, `{"error":"Invalid deployment ID"}`, http.StatusBadRequest)
		return
	}

	var deployment Deployment
	err = db.QueryRow(`
		SELECT id, repo, branch, sitename, created_at 
		FROM deployments WHERE id = ?
	`, id).Scan(&deployment.ID, &deployment.Repo, &deployment.Branch, &deployment.Sitename, &deployment.CreatedAt)

	if err != nil {
		if err == sql.ErrNoRows {
			http.Error(w, `{"error":"Deployment not found"}`, http.StatusNotFound)
		} else {
			http.Error(w, `{"error":"Database error"}`, http.StatusInternalServerError)
		}
		return
	}

	_, err = db.Exec("DELETE FROM deployments WHERE id = ?", id)
	if err != nil {
		http.Error(w, `{"error":"Failed to delete deployment"}`, http.StatusInternalServerError)
		return
	}

	wsHub.broadcastMessage("deployment_deleted", deployment)

	w.Header().Set("Content-Type", "application/json")
	w.Write([]byte(`{"message":"Deployment deleted successfully"}`))
}

func handleRepoConfigs(w http.ResponseWriter, r *http.Request) {
	switch r.Method {
	case "GET":
		getRepoConfigs(w, r)
	case "POST":
		createRepoConfig(w, r)
	case "PUT":
		updateRepoConfig(w, r)
	case "DELETE":
		deleteRepoConfig(w, r)
	default:
		http.Error(w, `{"error":"Method not allowed"}`, http.StatusMethodNotAllowed)
	}
}

func getRepoConfigs(w http.ResponseWriter, r *http.Request) {
	rows, err := db.Query(`
		SELECT id, repo, custom_script, wpcli_commands, created_at 
		FROM repo_configs 
		ORDER BY created_at DESC
	`)
	if err != nil {
		http.Error(w, `{"error":"Failed to fetch repo configs"}`, http.StatusInternalServerError)
		return
	}
	defer rows.Close()

	var configs []RepoConfig
	for rows.Next() {
		var config RepoConfig
		err := rows.Scan(&config.ID, &config.Repo, &config.CustomScript, &config.WpcliCommands, &config.CreatedAt)
		if err != nil {
			http.Error(w, `{"error":"Failed to scan repo config"}`, http.StatusInternalServerError)
			return
		}
		configs = append(configs, config)
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(configs)
}

func createRepoConfig(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Repo          string `json:"repo"`
		CustomScript  string `json:"custom_script"`
		WpcliCommands string `json:"wpcli_commands"`
	}

	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, `{"error":"Invalid JSON"}`, http.StatusBadRequest)
		return
	}

	if req.Repo == "" {
		http.Error(w, `{"error":"Repository name is required"}`, http.StatusBadRequest)
		return
	}

	result, err := db.Exec(`
		INSERT INTO repo_configs (repo, custom_script, wpcli_commands) 
		VALUES (?, ?, ?)
	`, strings.ToLower(req.Repo), req.CustomScript, req.WpcliCommands)

	if err != nil {
		http.Error(w, `{"error":"Failed to create repo config"}`, http.StatusInternalServerError)
		return
	}

	id, err := result.LastInsertId()
	if err != nil {
		http.Error(w, `{"error":"Failed to get config ID"}`, http.StatusInternalServerError)
		return
	}

	var config RepoConfig
	err = db.QueryRow(`
		SELECT id, repo, custom_script, wpcli_commands, created_at 
		FROM repo_configs WHERE id = ?
	`, id).Scan(&config.ID, &config.Repo, &config.CustomScript, &config.WpcliCommands, &config.CreatedAt)

	if err != nil {
		http.Error(w, `{"error":"Failed to fetch created config"}`, http.StatusInternalServerError)
		return
	}

	wsHub.broadcastMessage("config_created", config)

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusCreated)
	json.NewEncoder(w).Encode(config)
}

func updateRepoConfig(w http.ResponseWriter, r *http.Request) {
	path := strings.TrimPrefix(r.URL.Path, "/api/repo-configs/")
	id, err := strconv.Atoi(path)
	if err != nil {
		http.Error(w, `{"error":"Invalid config ID"}`, http.StatusBadRequest)
		return
	}

	var req struct {
		Repo          string `json:"repo"`
		CustomScript  string `json:"custom_script"`
		WpcliCommands string `json:"wpcli_commands"`
	}

	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, `{"error":"Invalid JSON"}`, http.StatusBadRequest)
		return
	}

	_, err = db.Exec(`
		UPDATE repo_configs 
		SET repo = ?, custom_script = ?, wpcli_commands = ? 
		WHERE id = ?
	`, strings.ToLower(req.Repo), req.CustomScript, req.WpcliCommands, id)

	if err != nil {
		http.Error(w, `{"error":"Failed to update repo config"}`, http.StatusInternalServerError)
		return
	}

	var config RepoConfig
	err = db.QueryRow(`
		SELECT id, repo, custom_script, wpcli_commands, created_at 
		FROM repo_configs WHERE id = ?
	`, id).Scan(&config.ID, &config.Repo, &config.CustomScript, &config.WpcliCommands, &config.CreatedAt)

	if err != nil {
		http.Error(w, `{"error":"Failed to fetch updated config"}`, http.StatusInternalServerError)
		return
	}

	wsHub.broadcastMessage("config_updated", config)

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(config)
}

func deleteRepoConfig(w http.ResponseWriter, r *http.Request) {
	path := strings.TrimPrefix(r.URL.Path, "/api/repo-configs/")
	id, err := strconv.Atoi(path)
	if err != nil {
		http.Error(w, `{"error":"Invalid config ID"}`, http.StatusBadRequest)
		return
	}

	var config RepoConfig
	err = db.QueryRow(`
		SELECT id, repo, custom_script, wpcli_commands, created_at 
		FROM repo_configs WHERE id = ?
	`, id).Scan(&config.ID, &config.Repo, &config.CustomScript, &config.WpcliCommands, &config.CreatedAt)

	if err != nil {
		if err == sql.ErrNoRows {
			http.Error(w, `{"error":"Config not found"}`, http.StatusNotFound)
		} else {
			http.Error(w, `{"error":"Database error"}`, http.StatusInternalServerError)
		}
		return
	}

	_, err = db.Exec("DELETE FROM repo_configs WHERE id = ?", id)
	if err != nil {
		http.Error(w, `{"error":"Failed to delete config"}`, http.StatusInternalServerError)
		return
	}

	wsHub.broadcastMessage("config_deleted", config)

	w.Header().Set("Content-Type", "application/json")
	w.Write([]byte(`{"message":"Config deleted successfully"}`))
}

func handleRepoZips(w http.ResponseWriter, r *http.Request) {
	if r.Method != "GET" {
		http.Error(w, `{"error":"Method not allowed"}`, http.StatusMethodNotAllowed)
		return
	}

	query := `
		SELECT rz.id, rz.repo_config_id, rz.zip_path, rz.created_at, rc.repo
		FROM repo_zips rz
		JOIN repo_configs rc ON rz.repo_config_id = rc.id
		ORDER BY rz.created_at DESC
	`

	rows, err := db.Query(query)
	if err != nil {
		http.Error(w, `{"error":"Failed to fetch repo zips"}`, http.StatusInternalServerError)
		return
	}
	defer rows.Close()

	var zips []struct {
		RepoZip
		RepoName string `json:"repo_name"`
	}

	for rows.Next() {
		var zip struct {
			RepoZip
			RepoName string `json:"repo_name"`
		}
		err := rows.Scan(&zip.ID, &zip.RepoConfigID, &zip.ZipPath, &zip.CreatedAt, &zip.RepoName)
		if err != nil {
			http.Error(w, `{"error":"Failed to scan repo zip"}`, http.StatusInternalServerError)
			return
		}
		zips = append(zips, zip)
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(zips)
}
