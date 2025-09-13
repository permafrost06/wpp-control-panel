package main

import "time"

type User struct {
	ID           int       `json:"id"`
	Username     string    `json:"username"`
	PasswordHash string    `json:"-"`
	Role         string    `json:"role"`
	CreatedAt    time.Time `json:"created_at"`
}

type Deployment struct {
	ID          int       `json:"id"`
	Repo        *string   `json:"repo"`
	Branch      *string   `json:"branch"`
	Sitename    string    `json:"sitename"`
	Description *string   `json:"description"`
	CreatedAt   time.Time `json:"created_at"`
}

type Repository struct {
	ID            int       `json:"id"`
	Repo          string    `json:"repo"`
	BuildMode     string    `json:"build_mode"`
	WpcliCommands string    `json:"wpcli_commands"`
	CreatedAt     time.Time `json:"created_at"`
}

type DockerBuildConfig struct {
	ID           int       `json:"id"`
	RepositoryID int       `json:"repository_id"`
	CustomScript string    `json:"custom_script"`
	ZipPaths     []string  `json:"zip_paths"`
	CreatedAt    time.Time `json:"created_at"`
}

type GitHubWorkflowConfig struct {
	ID            int       `json:"id"`
	RepositoryID  int       `json:"repository_id"`
	WorkflowName  *string   `json:"workflow_name"`
	ArtifactNames []string  `json:"artifact_names"`
	CreatedAt     time.Time `json:"created_at"`
}

// API response types
type RepoConfigResponse struct {
	ID            int       `json:"id"`
	Repo          string    `json:"repo"`
	BuildMode     string    `json:"build_mode"`
	WpcliCommands string    `json:"wpcli_commands"`
	CreatedAt     time.Time `json:"created_at"`
	// Docker-specific fields (only present when build_mode = "docker")
	CustomScript *string  `json:"custom_script,omitempty"`
	ZipPaths     []string `json:"zip_paths,omitempty"`
	// Workflow-specific fields (only present when build_mode = "github_workflow")
	WorkflowName  *string  `json:"workflow_name,omitempty"`
	ArtifactNames []string `json:"artifact_names,omitempty"`
}

type LoginRequest struct {
	Username string `json:"username"`
	Password string `json:"password"`
}

type LoginResponse struct {
	Token        string `json:"token"`
	RefreshToken string `json:"refresh_token"`
	User         User   `json:"user"`
}

type WSMessage struct {
	Type string      `json:"type"`
	Data interface{} `json:"data"`
}
