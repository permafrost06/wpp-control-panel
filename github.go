package main

import (
	"context"
	"crypto/rsa"
	"crypto/x509"
	"encoding/base64"
	"encoding/json"
	"encoding/pem"
	"fmt"
	"net/http"
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/golang-jwt/jwt/v5"
	"github.com/google/go-github/v57/github"
)

type GitHubAppConfig struct {
	AppID      int64
	PrivateKey *rsa.PrivateKey
}

type GitHubBranch struct {
	Name string `json:"name"`
	SHA  string `json:"sha"`
}

type DeployRequest struct {
	Repo   string `json:"repo"`
	Branch string `json:"branch"`
}

type DeployResponse struct {
	Status  string `json:"status"`
	Message string `json:"message"`
}

var githubAppConfig *GitHubAppConfig

func initGitHubApp() error {
	appIDStr := os.Getenv("GITHUB_APP_ID")
	if appIDStr == "" {
		return fmt.Errorf("GITHUB_APP_ID environment variable is required")
	}

	appID, err := strconv.ParseInt(appIDStr, 10, 64)
	if err != nil {
		return fmt.Errorf("invalid GITHUB_APP_ID: %v", err)
	}

	privateKeyPEM := os.Getenv("GITHUB_APP_PRIVATE_KEY")
	if privateKeyPEM == "" {
		return fmt.Errorf("GITHUB_APP_PRIVATE_KEY environment variable is required")
	}

	// Handle base64 encoded private key
	if !strings.Contains(privateKeyPEM, "-----BEGIN") {
		decoded, err := base64.StdEncoding.DecodeString(privateKeyPEM)
		if err != nil {
			return fmt.Errorf("failed to decode base64 private key: %v", err)
		}
		privateKeyPEM = string(decoded)
	}

	// Parse the private key
	block, _ := pem.Decode([]byte(privateKeyPEM))
	if block == nil {
		return fmt.Errorf("failed to parse PEM block from private key")
	}

	privateKey, err := x509.ParsePKCS1PrivateKey(block.Bytes)
	if err != nil {
		// Try PKCS8 format
		key, err2 := x509.ParsePKCS8PrivateKey(block.Bytes)
		if err2 != nil {
			return fmt.Errorf("failed to parse private key: %v (PKCS1: %v, PKCS8: %v)", err, err, err2)
		}
		var ok bool
		privateKey, ok = key.(*rsa.PrivateKey)
		if !ok {
			return fmt.Errorf("private key is not an RSA key")
		}
	}

	githubAppConfig = &GitHubAppConfig{
		AppID:      appID,
		PrivateKey: privateKey,
	}

	return nil
}

func generateAppJWT() (string, error) {
	now := time.Now()
	claims := jwt.MapClaims{
		"iat": now.Unix(),
		"exp": now.Add(10 * time.Minute).Unix(),
		"iss": githubAppConfig.AppID,
	}

	token := jwt.NewWithClaims(jwt.SigningMethodRS256, claims)
	return token.SignedString(githubAppConfig.PrivateKey)
}

func getInstallationID(owner, repo string) (int64, error) {
	appJWT, err := generateAppJWT()
	if err != nil {
		return 0, fmt.Errorf("failed to generate app JWT: %v", err)
	}

	client := github.NewClient(nil).WithAuthToken(appJWT)
	ctx := context.Background()

	installation, _, err := client.Apps.FindRepositoryInstallation(ctx, owner, repo)
	if err != nil {
		return 0, fmt.Errorf("failed to find installation: %v", err)
	}

	return installation.GetID(), nil
}

func getInstallationToken(installationID int64) (string, error) {
	appJWT, err := generateAppJWT()
	if err != nil {
		return "", fmt.Errorf("failed to generate app JWT: %v", err)
	}

	client := github.NewClient(nil).WithAuthToken(appJWT)
	ctx := context.Background()

	token, _, err := client.Apps.CreateInstallationToken(ctx, installationID, &github.InstallationTokenOptions{})
	if err != nil {
		return "", fmt.Errorf("failed to create installation token: %v", err)
	}

	return token.GetToken(), nil
}

func getRepositoryBranches(owner, repo string) ([]GitHubBranch, error) {
	installationID, err := getInstallationID(owner, repo)
	if err != nil {
		return nil, fmt.Errorf("failed to get installation ID: %v", err)
	}

	installationToken, err := getInstallationToken(installationID)
	if err != nil {
		return nil, fmt.Errorf("failed to get installation token: %v", err)
	}

	client := github.NewClient(nil).WithAuthToken(installationToken)
	ctx := context.Background()

	var allBranches []GitHubBranch
	opts := &github.BranchListOptions{
		ListOptions: github.ListOptions{PerPage: 100},
	}

	for {
		branches, resp, err := client.Repositories.ListBranches(ctx, owner, repo, opts)
		if err != nil {
			return nil, fmt.Errorf("failed to list branches: %v", err)
		}

		for _, branch := range branches {
			allBranches = append(allBranches, GitHubBranch{
				Name: branch.GetName(),
				SHA:  branch.GetCommit().GetSHA(),
			})
		}

		if resp.NextPage == 0 {
			break
		}
		opts.Page = resp.NextPage
	}

	return allBranches, nil
}

func triggerDeployment(repo, branch string) error {
	deployToken := os.Getenv("DEPLOY_API_TOKEN")
	if deployToken == "" {
		return fmt.Errorf("DEPLOY_API_TOKEN environment variable is required")
	}

	webhookURL := os.Getenv("WEBHOOK_LISTENER_URL")
	if webhookURL == "" {
		webhookURL = "http://localhost:3000"
	}

	deployReq := DeployRequest{
		Repo:   repo,
		Branch: branch,
	}

	reqBody, err := json.Marshal(deployReq)
	if err != nil {
		return fmt.Errorf("failed to marshal request: %v", err)
	}

	req, err := http.NewRequest("POST", webhookURL+"/trigger-deploy", strings.NewReader(string(reqBody)))
	if err != nil {
		return fmt.Errorf("failed to create request: %v", err)
	}

	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Basic "+base64.StdEncoding.EncodeToString([]byte("api:"+deployToken)))

	client := &http.Client{Timeout: 30 * time.Second}
	resp, err := client.Do(req)
	if err != nil {
		return fmt.Errorf("failed to send request: %v", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		var errResp map[string]interface{}
		json.NewDecoder(resp.Body).Decode(&errResp)
		if errMsg, ok := errResp["error"].(string); ok {
			return fmt.Errorf("deployment failed: %s", errMsg)
		}
		return fmt.Errorf("deployment failed with status %d", resp.StatusCode)
	}

	return nil
}
