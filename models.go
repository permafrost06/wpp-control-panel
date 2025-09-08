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
	ID        int       `json:"id"`
	Repo      string    `json:"repo"`
	Branch    string    `json:"branch"`
	Sitename  string    `json:"sitename"`
	CreatedAt time.Time `json:"created_at"`
}

type RepoConfig struct {
	ID            int       `json:"id"`
	Repo          string    `json:"repo"`
	CustomScript  string    `json:"custom_script"`
	WpcliCommands string    `json:"wpcli_commands"`
	CreatedAt     time.Time `json:"created_at"`
	RepoZips      []RepoZip `json:"repo_zips"`
}

type RepoZip struct {
	ID           int       `json:"id"`
	RepoConfigID int       `json:"repo_config_id"`
	ZipPath      string    `json:"zip_path"`
	CreatedAt    time.Time `json:"created_at"`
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
