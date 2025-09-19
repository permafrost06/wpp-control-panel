package main

import (
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"os/exec"
	"strconv"
	"strings"
)

func validateZipPaths(zipPaths []string) ([]string, error) {
	var validPaths []string

	for _, zipPath := range zipPaths {
		if strings.TrimSpace(zipPath) != "" {
			validPaths = append(validPaths, zipPath)
		}
	}

	if len(validPaths) == 0 {
		return nil, errors.New("repo_zips array cannot be empty")
	}

	return validPaths, nil
}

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

	// Call wpp-deployer delete command with --force flag
	cmd := exec.Command("wpp-deployer", "delete", deployment.Sitename, "--force")
	output, err := cmd.CombinedOutput()
	if err != nil {
		http.Error(w, `{"error":"Failed to delete site: `+string(output)+`"}`, http.StatusInternalServerError)
		return
	}

	// Only remove from database if site deletion was successful
	_, err = db.Exec("DELETE FROM deployments WHERE id = ?", id)
	if err != nil {
		http.Error(w, `{"error":"Failed to delete deployment from database"}`, http.StatusInternalServerError)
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
		SELECT id, repo, build_mode, wpcli_commands, created_at 
		FROM repositories 
		ORDER BY created_at DESC
	`)
	if err != nil {
		http.Error(w, `{"error":"Failed to fetch repo configs"}`, http.StatusInternalServerError)
		return
	}
	defer rows.Close()

	var configs []RepoConfigResponse
	for rows.Next() {
		var config RepoConfigResponse
		err := rows.Scan(&config.ID, &config.Repo, &config.BuildMode, &config.WpcliCommands, &config.CreatedAt)
		if err != nil {
			http.Error(w, `{"error":"Failed to scan repo config"}`, http.StatusInternalServerError)
			return
		}

		if config.BuildMode == "docker" {
			// Fetch Docker configuration
			var customScript string
			var zipPathsJSON string
			err := db.QueryRow(`
				SELECT custom_script, zip_paths 
				FROM docker_build_configs 
				WHERE repository_id = ?
			`, config.ID).Scan(&customScript, &zipPathsJSON)

			if err != nil {
				http.Error(w, `{"error":"Failed to fetch docker config"}`, http.StatusInternalServerError)
				return
			}

			config.CustomScript = &customScript

			// Parse zip paths JSON
			var zipPaths []string
			if err := json.Unmarshal([]byte(zipPathsJSON), &zipPaths); err != nil {
				http.Error(w, `{"error":"Failed to parse zip paths"}`, http.StatusInternalServerError)
				return
			}
			config.ZipPaths = zipPaths

		} else if config.BuildMode == "github_workflow" {
			// Fetch GitHub workflow configuration
			var workflowName sql.NullString
			var artifactNamesJSON string
			err := db.QueryRow(`
				SELECT workflow_name, artifact_names 
				FROM github_workflow_configs 
				WHERE repository_id = ?
			`, config.ID).Scan(&workflowName, &artifactNamesJSON)

			if err != nil {
				http.Error(w, `{"error":"Failed to fetch workflow config"}`, http.StatusInternalServerError)
				return
			}

			if workflowName.Valid {
				config.WorkflowName = &workflowName.String
			}

			// Parse artifact names JSON
			var artifactNames []string
			if err := json.Unmarshal([]byte(artifactNamesJSON), &artifactNames); err != nil {
				http.Error(w, `{"error":"Failed to parse artifact names"}`, http.StatusInternalServerError)
				return
			}
			config.ArtifactNames = artifactNames
		}

		configs = append(configs, config)
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(configs)
}

func createRepoConfig(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Repo          string   `json:"repo"`
		BuildMode     string   `json:"build_mode"`
		CustomScript  string   `json:"custom_script"`
		WpcliCommands string   `json:"wpcli_commands"`
		RepoZips      []string `json:"repo_zips"`
		WorkflowName  *string  `json:"workflow_name"`
		ArtifactNames []string `json:"artifact_names"`
	}

	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, `{"error":"Invalid JSON"}`, http.StatusBadRequest)
		return
	}

	if req.Repo == "" {
		http.Error(w, `{"error":"Repository name is required"}`, http.StatusBadRequest)
		return
	}

	if req.BuildMode == "" {
		req.BuildMode = "docker" // Default to docker for backward compatibility
	}

	if req.BuildMode != "docker" && req.BuildMode != "github_workflow" {
		http.Error(w, `{"error":"Build mode must be 'docker' or 'github_workflow'"}`, http.StatusBadRequest)
		return
	}

	// Validate based on build mode
	if req.BuildMode == "docker" {
		validZips, err := validateZipPaths(req.RepoZips)
		if err != nil {
			http.Error(w, `{"error":"`+err.Error()+`"}`, http.StatusBadRequest)
			return
		}
		req.RepoZips = validZips
	} else if req.BuildMode == "github_workflow" {
		if len(req.ArtifactNames) == 0 {
			http.Error(w, `{"error":"Artifact names are required for GitHub workflow mode"}`, http.StatusBadRequest)
			return
		}
	}

	// Create repository record
	result, err := db.Exec(`
		INSERT INTO repositories (repo, build_mode, wpcli_commands) 
		VALUES (?, ?, ?)
	`, strings.ToLower(req.Repo), req.BuildMode, req.WpcliCommands)

	if err != nil {
		http.Error(w, `{"error":"Failed to create repository"}`, http.StatusInternalServerError)
		return
	}

	id, err := result.LastInsertId()
	if err != nil {
		http.Error(w, `{"error":"Failed to get repository ID"}`, http.StatusInternalServerError)
		return
	}

	// Create mode-specific configuration
	if req.BuildMode == "docker" {
		zipPathsJSON, _ := json.Marshal(req.RepoZips)
		_, err = db.Exec(`
			INSERT INTO docker_build_configs (repository_id, custom_script, zip_paths) 
			VALUES (?, ?, ?)
		`, id, req.CustomScript, string(zipPathsJSON))

		if err != nil {
			http.Error(w, `{"error":"Failed to create docker config"}`, http.StatusInternalServerError)
			return
		}
	} else if req.BuildMode == "github_workflow" {
		artifactNamesJSON, _ := json.Marshal(req.ArtifactNames)
		_, err = db.Exec(`
			INSERT INTO github_workflow_configs (repository_id, workflow_name, artifact_names) 
			VALUES (?, ?, ?)
		`, id, req.WorkflowName, string(artifactNamesJSON))

		if err != nil {
			http.Error(w, `{"error":"Failed to create workflow config"}`, http.StatusInternalServerError)
			return
		}
	}

	// Fetch created configuration
	var config RepoConfigResponse
	err = db.QueryRow(`
		SELECT id, repo, build_mode, wpcli_commands, created_at 
		FROM repositories WHERE id = ?
	`, id).Scan(&config.ID, &config.Repo, &config.BuildMode, &config.WpcliCommands, &config.CreatedAt)

	if err != nil {
		http.Error(w, `{"error":"Failed to fetch created config"}`, http.StatusInternalServerError)
		return
	}

	// Fetch mode-specific configuration
	if config.BuildMode == "docker" {
		var customScript string
		var zipPathsJSON string
		err := db.QueryRow(`
			SELECT custom_script, zip_paths 
			FROM docker_build_configs 
			WHERE repository_id = ?
		`, config.ID).Scan(&customScript, &zipPathsJSON)

		if err != nil {
			http.Error(w, `{"error":"Failed to fetch docker config"}`, http.StatusInternalServerError)
			return
		}

		config.CustomScript = &customScript

		// Parse zip paths JSON
		var zipPaths []string
		json.Unmarshal([]byte(zipPathsJSON), &zipPaths)
		config.ZipPaths = zipPaths

	} else if config.BuildMode == "github_workflow" {
		var workflowName sql.NullString
		var artifactNamesJSON string
		err := db.QueryRow(`
			SELECT workflow_name, artifact_names 
			FROM github_workflow_configs 
			WHERE repository_id = ?
		`, config.ID).Scan(&workflowName, &artifactNamesJSON)

		if err != nil {
			http.Error(w, `{"error":"Failed to fetch workflow config"}`, http.StatusInternalServerError)
			return
		}

		if workflowName.Valid {
			config.WorkflowName = &workflowName.String
		}

		var artifactNames []string
		json.Unmarshal([]byte(artifactNamesJSON), &artifactNames)
		config.ArtifactNames = artifactNames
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
		Repo          string   `json:"repo"`
		BuildMode     string   `json:"build_mode"`
		CustomScript  string   `json:"custom_script"`
		WpcliCommands string   `json:"wpcli_commands"`
		RepoZips      []string `json:"repo_zips"`
		WorkflowName  *string  `json:"workflow_name"`
		ArtifactNames []string `json:"artifact_names"`
	}

	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, `{"error":"Invalid JSON"}`, http.StatusBadRequest)
		return
	}

	// Get current repository to check build mode
	var currentBuildMode string
	err = db.QueryRow(`SELECT build_mode FROM repositories WHERE id = ?`, id).Scan(&currentBuildMode)
	if err != nil {
		http.Error(w, `{"error":"Repository not found"}`, http.StatusNotFound)
		return
	}

	// If build mode is changing, validate and handle the switch
	if req.BuildMode != "" && req.BuildMode != currentBuildMode {
		if req.BuildMode != "docker" && req.BuildMode != "github_workflow" {
			http.Error(w, `{"error":"Build mode must be 'docker' or 'github_workflow'"}`, http.StatusBadRequest)
			return
		}

		// Delete old config
		if currentBuildMode == "docker" {
			db.Exec(`DELETE FROM docker_build_configs WHERE repository_id = ?`, id)
		} else if currentBuildMode == "github_workflow" {
			db.Exec(`DELETE FROM github_workflow_configs WHERE repository_id = ?`, id)
		}
		currentBuildMode = req.BuildMode
	} else {
		req.BuildMode = currentBuildMode
	}

	// Validate based on build mode
	if req.BuildMode == "docker" {
		validZips, err := validateZipPaths(req.RepoZips)
		if err != nil {
			http.Error(w, `{"error":"`+err.Error()+`"}`, http.StatusBadRequest)
			return
		}
		req.RepoZips = validZips
	} else if req.BuildMode == "github_workflow" {
		if len(req.ArtifactNames) == 0 {
			http.Error(w, `{"error":"Artifact names are required for GitHub workflow mode"}`, http.StatusBadRequest)
			return
		}
	}

	// Update repository record
	_, err = db.Exec(`
		UPDATE repositories 
		SET repo = ?, build_mode = ?, wpcli_commands = ? 
		WHERE id = ?
	`, strings.ToLower(req.Repo), req.BuildMode, req.WpcliCommands, id)

	if err != nil {
		http.Error(w, `{"error":"Failed to update repository"}`, http.StatusInternalServerError)
		return
	}

	// Update or create mode-specific configuration
	if req.BuildMode == "docker" {
		zipPathsJSON, _ := json.Marshal(req.RepoZips)
		// Try update first, then insert if not exists
		result, err := db.Exec(`
			UPDATE docker_build_configs 
			SET custom_script = ?, zip_paths = ? 
			WHERE repository_id = ?
		`, req.CustomScript, string(zipPathsJSON), id)

		if err != nil {
			http.Error(w, `{"error":"Failed to update docker config"}`, http.StatusInternalServerError)
			return
		}

		// If no rows affected, insert new config
		rowsAffected, _ := result.RowsAffected()
		if rowsAffected == 0 {
			_, err = db.Exec(`
				INSERT INTO docker_build_configs (repository_id, custom_script, zip_paths) 
				VALUES (?, ?, ?)
			`, id, req.CustomScript, string(zipPathsJSON))

			if err != nil {
				http.Error(w, `{"error":"Failed to create docker config"}`, http.StatusInternalServerError)
				return
			}
		}

	} else if req.BuildMode == "github_workflow" {
		artifactNamesJSON, _ := json.Marshal(req.ArtifactNames)
		// Try update first, then insert if not exists
		result, err := db.Exec(`
			UPDATE github_workflow_configs 
			SET workflow_name = ?, artifact_names = ? 
			WHERE repository_id = ?
		`, req.WorkflowName, string(artifactNamesJSON), id)

		if err != nil {
			http.Error(w, `{"error":"Failed to update workflow config"}`, http.StatusInternalServerError)
			return
		}

		// If no rows affected, insert new config
		rowsAffected, _ := result.RowsAffected()
		if rowsAffected == 0 {
			_, err = db.Exec(`
				INSERT INTO github_workflow_configs (repository_id, workflow_name, artifact_names) 
				VALUES (?, ?, ?)
			`, id, req.WorkflowName, string(artifactNamesJSON))

			if err != nil {
				http.Error(w, `{"error":"Failed to create workflow config"}`, http.StatusInternalServerError)
				return
			}
		}
	}

	// Fetch updated configuration
	var config RepoConfigResponse
	err = db.QueryRow(`
		SELECT id, repo, build_mode, wpcli_commands, created_at 
		FROM repositories WHERE id = ?
	`, id).Scan(&config.ID, &config.Repo, &config.BuildMode, &config.WpcliCommands, &config.CreatedAt)

	if err != nil {
		http.Error(w, `{"error":"Failed to fetch updated config"}`, http.StatusInternalServerError)
		return
	}

	// Fetch mode-specific configuration
	if config.BuildMode == "docker" {
		var customScript string
		var zipPathsJSON string
		err := db.QueryRow(`
			SELECT custom_script, zip_paths 
			FROM docker_build_configs 
			WHERE repository_id = ?
		`, config.ID).Scan(&customScript, &zipPathsJSON)

		if err != nil {
			http.Error(w, `{"error":"Failed to fetch docker config"}`, http.StatusInternalServerError)
			return
		}

		config.CustomScript = &customScript

		// Parse zip paths JSON
		var zipPaths []string
		json.Unmarshal([]byte(zipPathsJSON), &zipPaths)
		config.ZipPaths = zipPaths

	} else if config.BuildMode == "github_workflow" {
		var workflowName sql.NullString
		var artifactNamesJSON string
		err := db.QueryRow(`
			SELECT workflow_name, artifact_names 
			FROM github_workflow_configs 
			WHERE repository_id = ?
		`, config.ID).Scan(&workflowName, &artifactNamesJSON)

		if err != nil {
			http.Error(w, `{"error":"Failed to fetch workflow config"}`, http.StatusInternalServerError)
			return
		}

		if workflowName.Valid {
			config.WorkflowName = &workflowName.String
		}

		var artifactNames []string
		json.Unmarshal([]byte(artifactNamesJSON), &artifactNames)
		config.ArtifactNames = artifactNames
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

	var config RepoConfigResponse
	err = db.QueryRow(`
		SELECT id, repo, build_mode, wpcli_commands, created_at 
		FROM repositories WHERE id = ?
	`, id).Scan(&config.ID, &config.Repo, &config.BuildMode, &config.WpcliCommands, &config.CreatedAt)

	if err != nil {
		if err == sql.ErrNoRows {
			http.Error(w, `{"error":"Config not found"}`, http.StatusNotFound)
		} else {
			http.Error(w, `{"error":"Database error"}`, http.StatusInternalServerError)
		}
		return
	}

	// The CASCADE DELETE will automatically remove docker_build_configs and github_workflow_configs
	// But let's be explicit for clarity
	if config.BuildMode == "docker" {
		db.Exec("DELETE FROM docker_build_configs WHERE repository_id = ?", id)
	} else if config.BuildMode == "github_workflow" {
		db.Exec("DELETE FROM github_workflow_configs WHERE repository_id = ?", id)
	}

	_, err = db.Exec("DELETE FROM repositories WHERE id = ?", id)
	if err != nil {
		http.Error(w, `{"error":"Failed to delete repository"}`, http.StatusInternalServerError)
		return
	}

	wsHub.broadcastMessage("config_deleted", config)

	w.Header().Set("Content-Type", "application/json")
	w.Write([]byte(`{"message":"Config deleted successfully"}`))
}

func handleGitHubInstallation(w http.ResponseWriter, r *http.Request) {
	if r.Method != "GET" {
		http.Error(w, `{"error":"Method not allowed"}`, http.StatusMethodNotAllowed)
		return
	}

	// Extract owner and repo from URL path: /api/github/installation/owner/repo
	pathParts := strings.Split(strings.TrimPrefix(r.URL.Path, "/api/github/installation/"), "/")
	if len(pathParts) != 2 {
		http.Error(w, `{"error":"Invalid path format. Expected: /api/github/installation/owner/repo"}`, http.StatusBadRequest)
		return
	}

	owner, repo := pathParts[0], pathParts[1]
	if owner == "" || repo == "" {
		http.Error(w, `{"error":"Owner and repo are required"}`, http.StatusBadRequest)
		return
	}

	installationID, err := getInstallationID(owner, repo)
	if err != nil {
		http.Error(w, `{"error":"Failed to get installation ID: `+err.Error()+`"}`, http.StatusInternalServerError)
		return
	}

	response := map[string]interface{}{
		"installation_id": installationID,
		"owner":           owner,
		"repo":            repo,
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(response)
}

func handleGitHubBranches(w http.ResponseWriter, r *http.Request) {
	if r.Method != "GET" {
		http.Error(w, `{"error":"Method not allowed"}`, http.StatusMethodNotAllowed)
		return
	}

	// Extract owner and repo from URL path: /api/github/branches/owner/repo
	pathParts := strings.Split(strings.TrimPrefix(r.URL.Path, "/api/github/branches/"), "/")
	if len(pathParts) != 2 {
		http.Error(w, `{"error":"Invalid path format. Expected: /api/github/branches/owner/repo"}`, http.StatusBadRequest)
		return
	}

	owner, repo := pathParts[0], pathParts[1]
	if owner == "" || repo == "" {
		http.Error(w, `{"error":"Owner and repo are required"}`, http.StatusBadRequest)
		return
	}

	branches, err := getRepositoryBranches(owner, repo)
	if err != nil {
		http.Error(w, `{"error":"Failed to get branches: `+err.Error()+`"}`, http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(branches)
}

func handleTriggerDeploy(w http.ResponseWriter, r *http.Request) {
	if r.Method != "POST" {
		http.Error(w, `{"error":"Method not allowed"}`, http.StatusMethodNotAllowed)
		return
	}

	var req DeployRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, `{"error":"Invalid JSON"}`, http.StatusBadRequest)
		return
	}

	if req.Repo == "" || req.Branch == "" {
		http.Error(w, `{"error":"Both repo and branch are required"}`, http.StatusBadRequest)
		return
	}

	// Verify that the repo is configured and uses docker build mode
	var buildMode string
	err := db.QueryRow(`
		SELECT build_mode 
		FROM repositories 
		WHERE repo = ?
	`, strings.ToLower(req.Repo)).Scan(&buildMode)

	if err != nil {
		if err == sql.ErrNoRows {
			http.Error(w, `{"error":"Repository not configured in control panel"}`, http.StatusNotFound)
			return
		}
		http.Error(w, `{"error":"Database error"}`, http.StatusInternalServerError)
		return
	}

	if buildMode != "docker" {
		http.Error(w, `{"error":"Repository is not configured for Docker builds"}`, http.StatusBadRequest)
		return
	}

	// Trigger deployment
	err = triggerDeployment(req.Repo, req.Branch)
	if err != nil {
		http.Error(w, `{"error":"Failed to trigger deployment: `+err.Error()+`"}`, http.StatusInternalServerError)
		return
	}

	response := DeployResponse{
		Status:  "started",
		Message: fmt.Sprintf("Deployment started for %s:%s", req.Repo, req.Branch),
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(response)
}
