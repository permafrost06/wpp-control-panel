import { useState, useEffect } from 'react'
import { Link, useParams, useNavigate } from 'react-router-dom'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import api from '@/lib/api'

interface User {
  id: number
  username: string
  role: string
}

interface RepoConfig {
  id: number
  repo: string
  build_mode: string
  wpcli_commands: string
  created_at: string
  custom_script?: string
  zip_paths?: string[]
  workflow_name?: string
  artifact_names?: string[]
}

interface ProjectConfigProps {
  user: User
  onLogout: () => void
}

export default function ProjectConfig({ user, onLogout }: ProjectConfigProps) {
  const { repo } = useParams<{ repo: string }>()
  const navigate = useNavigate()
  const [config, setConfig] = useState<RepoConfig | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!repo) {
      navigate('/')
      return
    }
    
    loadProjectConfig()
  }, [repo])

  const loadProjectConfig = async () => {
    try {
      const response = await api.get('/api/repo-configs')
      const allConfigs = response.data || []
      
      // Find config for this repo
      const projectConfig = allConfigs.find((c: RepoConfig) => c.repo === repo)
      
      if (projectConfig) {
        setConfig(projectConfig)
      } else {
        setError('No configuration found for this project')
      }
      
    } catch (error) {
      console.error('Failed to load project config:', error)
      setError('Failed to load project configuration')
    } finally {
      setLoading(false)
    }
  }

  const handleLogout = () => {
    localStorage.removeItem('token')
    localStorage.removeItem('refresh_token')
    localStorage.removeItem('user')
    onLogout()
  }

  const handleDeleteProject = async () => {
    if (!config) return
    
    if (!confirm(`Are you sure you want to delete the project "${config.repo}"? This will remove the project configuration but not the deployments.`)) {
      return
    }

    try {
      await api.delete(`/api/repo-configs/${config.id}`)
      navigate('/')
    } catch (error: any) {
      setError(error.response?.data?.error || 'Failed to delete project')
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-lg">Loading configuration...</div>
      </div>
    )
  }

  if (!repo) {
    return null
  }

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <div className="bg-white shadow">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between items-center py-6">
            <div className="flex items-center text-sm text-gray-600">
              <Link to="/" className="hover:text-gray-900 transition-colors">
                Projects
              </Link>
              <span className="mx-2">/</span>
              <Link to={`/project/${encodeURIComponent(repo!)}`} className="hover:text-gray-900 transition-colors">
                {repo}
              </Link>
              <span className="mx-2">/</span>
              <span className="text-gray-900 font-medium">Configuration</span>
            </div>
            <div className="flex items-center space-x-4">
              <span className="text-gray-600">Welcome, {user.username}</span>
              <Button variant="outline" onClick={handleLogout}>
                Logout
              </Button>
            </div>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="max-w-4xl mx-auto py-6 sm:px-6 lg:px-8">
        {error && (
          <div className="mb-4 p-4 bg-red-50 border border-red-200 rounded-md">
            <div className="text-sm text-red-800">{error}</div>
          </div>
        )}

        {config ? (
          <div className="space-y-6">
            {/* Project Header */}
            <div className="flex items-center justify-between mb-6">
              <div className="flex items-center space-x-3">
                <h1 className="text-3xl font-bold text-gray-900">{config.repo}</h1>
                <Badge variant={config.build_mode === 'docker' ? 'default' : 'secondary'} className="text-sm">
                  {config.build_mode === 'docker' ? '🐳 Docker' : '⚙️ Workflow'}
                </Badge>
                <span className="text-sm text-gray-500">
                  Created: {new Date(config.created_at).toLocaleDateString()}
                </span>
              </div>
              <div className="flex space-x-3">
                <Link to={`/edit-project/${config.id}`}>
                  <Button>
                    Edit Configuration
                  </Button>
                </Link>
                <Button variant="destructive" onClick={handleDeleteProject}>
                  Delete Project
                </Button>
              </div>
            </div>

            {/* Configuration Overview */}
            <Card>
              <CardHeader>
                <CardTitle>Configuration Overview</CardTitle>
                <CardDescription>
                  Build and deployment settings for this project
                </CardDescription>
              </CardHeader>
            </Card>

            {/* Build Mode */}
            <Card>
              <CardHeader>
                <CardTitle>Build Mode</CardTitle>
                <CardDescription>How deployments are triggered and built</CardDescription>
              </CardHeader>
              <CardContent>
                <Badge variant={config.build_mode === 'docker' ? 'default' : 'secondary'} className="text-base p-2">
                  {config.build_mode === 'docker' ? '🐳 Docker Build' : '⚙️ GitHub Workflow'}
                </Badge>
                <p className="text-sm text-gray-600 mt-3">
                  {config.build_mode === 'docker' 
                    ? 'Uses Docker to build the project with custom scripts and zip file extraction'
                    : 'Uses GitHub Actions workflow artifacts for deployment'
                  }
                </p>
              </CardContent>
            </Card>

            {/* Docker Configuration */}
            {config.build_mode === 'docker' && (
              <>
                {config.custom_script && (
                  <Card>
                    <CardHeader>
                      <CardTitle>Custom Script</CardTitle>
                      <CardDescription>Custom build/deployment script executed during deployment</CardDescription>
                    </CardHeader>
                    <CardContent>
                      <div className="bg-gray-900 text-gray-100 p-4 rounded-lg overflow-x-auto">
                        <pre className="text-sm whitespace-pre-wrap font-mono">
                          {config.custom_script}
                        </pre>
                      </div>
                    </CardContent>
                  </Card>
                )}
                
                {config.zip_paths && config.zip_paths.length > 0 && (
                  <Card>
                    <CardHeader>
                      <CardTitle>Repository Zip Files</CardTitle>
                      <CardDescription>Zip file paths extracted during deployment</CardDescription>
                    </CardHeader>
                    <CardContent>
                      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                        {config.zip_paths.map((path, index) => (
                          <div key={index} className="bg-gray-50 p-3 rounded-lg">
                            <Badge variant="outline" className="font-mono text-sm">
                              {path}
                            </Badge>
                          </div>
                        ))}
                      </div>
                    </CardContent>
                  </Card>
                )}
              </>
            )}

            {/* Workflow Configuration */}
            {config.build_mode === 'github_workflow' && (
              <>
                {config.workflow_name && (
                  <Card>
                    <CardHeader>
                      <CardTitle>Workflow Name</CardTitle>
                      <CardDescription>Specific GitHub workflow to monitor</CardDescription>
                    </CardHeader>
                    <CardContent>
                      <div className="bg-gray-50 p-3 rounded-lg">
                        <Badge variant="outline" className="font-mono text-sm">
                          {config.workflow_name}
                        </Badge>
                      </div>
                    </CardContent>
                  </Card>
                )}
                
                {config.artifact_names && config.artifact_names.length > 0 && (
                  <Card>
                    <CardHeader>
                      <CardTitle>Artifact Names</CardTitle>
                      <CardDescription>GitHub Actions artifacts to download and deploy</CardDescription>
                    </CardHeader>
                    <CardContent>
                      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                        {config.artifact_names.map((name, index) => (
                          <div key={index} className="bg-gray-50 p-3 rounded-lg">
                            <Badge variant="outline" className="font-mono text-sm">
                              {name}
                            </Badge>
                          </div>
                        ))}
                      </div>
                    </CardContent>
                  </Card>
                )}
              </>
            )}

            {/* WP-CLI Commands */}
            {config.wpcli_commands && (
              <Card>
                <CardHeader>
                  <CardTitle>WP-CLI Commands</CardTitle>
                  <CardDescription>Commands executed after deployment to configure WordPress</CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="bg-gray-900 text-gray-100 p-4 rounded-lg overflow-x-auto">
                    <pre className="text-sm whitespace-pre-wrap font-mono">
                      {config.wpcli_commands}
                    </pre>
                  </div>
                </CardContent>
              </Card>
            )}
          </div>
        ) : (
          <div className="space-y-6">
            {/* Project Header */}
            <div className="flex items-center justify-between mb-6">
              <h1 className="text-3xl font-bold text-gray-900">{repo}</h1>
            </div>

            <Card>
              <CardContent className="text-center py-16">
                <div className="text-gray-500">
                  <p className="text-lg mb-4">No configuration found</p>
                  <p className="text-sm text-gray-400 mb-6">
                    This project doesn't have a configuration yet. Create one to enable deployments.
                  </p>
                  <Link to="/new-project" state={{ repo }}>
                    <Button>Create Configuration</Button>
                  </Link>
                </div>
              </CardContent>
            </Card>
          </div>
        )}
      </div>
    </div>
  )
}