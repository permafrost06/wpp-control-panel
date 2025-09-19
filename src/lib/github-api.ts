import api from './api'

export interface GitHubBranch {
  name: string
  sha: string
}

export interface DeployRequest {
  repo: string
  branch: string
}

export interface DeployResponse {
  status: string
  message: string
}

export class GitHubApiService {
  static async getInstallationId(owner: string, repo: string): Promise<{ installation_id: number; owner: string; repo: string }> {
    const response = await api.get(`/api/github/installation/${owner}/${repo}`)
    return response.data
  }

  static async getBranches(owner: string, repo: string): Promise<GitHubBranch[]> {
    const response = await api.get(`/api/github/branches/${owner}/${repo}`)
    return response.data
  }

  static async triggerDeployment(repo: string, branch: string): Promise<DeployResponse> {
    const response = await api.post('/api/deploy/trigger', {
      repo,
      branch
    })
    return response.data
  }
}

export default GitHubApiService