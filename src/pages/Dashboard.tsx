import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import api from '@/lib/api'

interface User {
  id: number
  username: string
  role: string
}

interface Deployment {
  id: number
  repo: string
  branch: string
  sitename: string
  created_at: string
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

interface Project {
  config: RepoConfig
  deployments: Deployment[]
}

interface DashboardProps {
  user: User
  onLogout: () => void
}

export default function Dashboard({ user, onLogout }: DashboardProps) {
  const [deployments, setDeployments] = useState<Deployment[]>([])
  const [projects, setProjects] = useState<Project[]>([])
  const [loading, setLoading] = useState(true)
  const [ws, setWs] = useState<WebSocket | null>(null)

  useEffect(() => {
    loadData()
    connectWebSocket()
    
    // Listen for token refresh events and reconnect WebSocket
    const handleTokenRefresh = () => {
      console.log('Token refreshed, reconnecting WebSocket...')
      if (ws) {
        ws.close()
      }
      connectWebSocket()
    }

    window.addEventListener('tokenRefreshed', handleTokenRefresh)

    return () => {
      if (ws) {
        ws.close()
      }
      window.removeEventListener('tokenRefreshed', handleTokenRefresh)
    }
  }, [])

  useEffect(() => {
    return () => {
      if (ws) {
        ws.close()
      }
    }
  }, [ws])

  const loadData = async () => {
    try {
      const [deploymentsRes, configsRes] = await Promise.all([
        api.get('/api/deployments'),
        api.get('/api/repo-configs')
      ])
      
      const deployments = deploymentsRes.data || []
      const configs = configsRes.data || []
      
      setDeployments(deployments)
      
      // Group deployments by repository to create projects
      const projectMap = new Map<string, Project>()
      
      // First, add all configs as projects (even if they have no deployments)
      configs.forEach((config: RepoConfig) => {
        projectMap.set(config.repo, {
          config,
          deployments: []
        })
      })
      
      // Then, add deployments to their respective projects
      deployments.forEach((deployment: Deployment) => {
        const project = projectMap.get(deployment.repo)
        if (project) {
          project.deployments.push(deployment)
        } else {
          // If deployment exists but no config, create a minimal project
          projectMap.set(deployment.repo, {
            config: {
              id: 0,
              repo: deployment.repo,
              build_mode: 'unknown',
              wpcli_commands: '',
              created_at: deployment.created_at
            },
            deployments: [deployment]
          })
        }
      })
      
      setProjects(Array.from(projectMap.values()).sort((a, b) => 
        new Date(b.config.created_at).getTime() - new Date(a.config.created_at).getTime()
      ))
      
    } catch (error) {
      console.error('Failed to load data:', error)
    } finally {
      setLoading(false)
    }
  }

  const connectWebSocket = () => {
    const token = localStorage.getItem('token')
    if (!token) {
      console.log('No token available for WebSocket connection')
      return
    }

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
    const host = window.location.host
    const websocket = new WebSocket(`${protocol}//${host}/ws?token=${encodeURIComponent(token)}`)

    websocket.onopen = () => {
      console.log('WebSocket connected')
    }

    websocket.onclose = (event) => {
      console.log('WebSocket disconnected. Code:', event.code, 'Reason:', event.reason)
      
      // If connection was closed due to auth issues (code 1008 or similar), 
      // wait a bit longer before reconnecting to allow token refresh
      const reconnectDelay = event.code === 1008 ? 1000 : 3000
      setTimeout(connectWebSocket, reconnectDelay)
    }

    websocket.onerror = (error) => {
      console.error('WebSocket error:', error)
    }

    websocket.onmessage = (event) => {
      try {
        const message = JSON.parse(event.data)
        handleWebSocketMessage(message)
      } catch (error) {
        console.error('WebSocket message error:', error)
      }
    }

    setWs(websocket)
  }

  const handleWebSocketMessage = (message: any) => {
    switch (message.type) {
      case 'deployment_created':
        setDeployments(prev => [message.data, ...prev])
        loadData() // Refresh projects when deployments change
        break
      case 'deployment_updated':
        setDeployments(prev => prev.map(d => d.id === message.data.id ? message.data : d))
        loadData() // Refresh projects when deployments change
        break
      case 'deployment_deleted':
        setDeployments(prev => prev.filter(d => d.id !== message.data.id))
        loadData() // Refresh projects when deployments change
        break
      case 'config_created':
        loadData() // Refresh projects when configs change
        break
      case 'config_updated':
        loadData() // Refresh projects when configs change
        break
      case 'config_deleted':
        loadData() // Refresh projects when configs change
        break
    }
  }

  const handleLogout = () => {
    localStorage.removeItem('token')
    localStorage.removeItem('refresh_token')
    localStorage.removeItem('user')
    onLogout()
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-lg">Loading...</div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <div className="bg-white shadow">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between items-center py-6">
            <h1 className="text-2xl font-bold text-gray-900">WPP Deployer Control Panel</h1>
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
      <div className="max-w-7xl mx-auto py-6 sm:px-6 lg:px-8">
        {/* Stats Cards */}
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 mb-6">
          <Card>
            <CardHeader>
              <CardTitle>Projects</CardTitle>
              <CardDescription>Active projects</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{projects.length}</div>
              <p className="text-xs text-muted-foreground">
                {projects.length === 1 ? 'project' : 'projects'} configured
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Deployments</CardTitle>
              <CardDescription>Total deployments</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{deployments.length}</div>
              <p className="text-xs text-muted-foreground">
                {deployments.length === 1 ? 'branch' : 'branches'} deployed
              </p>
            </CardContent>
          </Card>
        </div>

        {/* All Projects */}
        <div className="flex justify-between items-center mb-4">
          <h2 className="text-xl font-semibold text-gray-900">All Projects</h2>
          <Link to="/new-project">
            <Button>New Project</Button>
          </Link>
        </div>

        {projects.length === 0 ? (
          <Card>
            <CardContent className="text-center py-16">
              <div className="text-gray-500">
                <p className="text-lg mb-4">No projects yet</p>
                <p className="text-sm text-gray-400 mb-6">
                  Create your first project to get started with deployments.
                </p>
                <Link to="/new-project">
                  <Button>Create Your First Project</Button>
                </Link>
              </div>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-4">
            {projects.map((project) => (
              <Link key={project.config.repo} to={`/project/${encodeURIComponent(project.config.repo)}`} className="block">
                <Card className="overflow-hidden hover:shadow-md transition-shadow cursor-pointer">
                  <CardContent className="p-6">
                    <div className="flex items-center justify-between">
                      {/* Left side - Project info */}
                      <div className="flex items-center space-x-4">
                        <div>
                          <div className="flex items-center space-x-3">
                            <h3 className="text-xl font-semibold text-gray-900">{project.config.repo}</h3>
                            {project.config.build_mode !== 'unknown' && (
                              <Badge variant={project.config.build_mode === 'docker' ? 'default' : 'secondary'} className="text-xs">
                                {project.config.build_mode === 'docker' ? '🐳 Docker' : '⚙️ Workflow'}
                              </Badge>
                            )}
                          </div>
                          <p className="text-gray-600 mt-1">
                            {project.deployments.length} {project.deployments.length === 1 ? 'branch' : 'branches'} deployed
                          </p>
                        </div>
                      </div>

                      {/* Right side - Action buttons */}
                      <div className="flex items-center space-x-3">
                        <a
                          href={`https://github.com/${project.config.repo}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-gray-600 hover:text-gray-800 transition-colors"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <Button variant="ghost" size="sm">
                            GitHub
                          </Button>
                        </a>
                      </div>
                    </div>

                    {/* Deployment preview */}
                    {project.deployments.length > 0 && (
                      <div className="mt-4 pt-4 border-t">
                        <div className="flex flex-wrap items-center gap-3">
                          <span className="text-sm font-medium text-gray-700">Recent branches:</span>
                          {project.deployments.slice(0, 4).map((deployment) => (
                            <a
                              key={deployment.id}
                              href={`https://${deployment.sitename}.nshlog.com/wp-admin/`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="hover:scale-105 transition-transform"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <Badge variant="outline" className="text-xs hover:bg-blue-50 hover:border-blue-300 cursor-pointer">
                                {deployment.branch}
                              </Badge>
                            </a>
                          ))}
                          {project.deployments.length > 4 && (
                            <span className="text-xs text-gray-500">
                              +{project.deployments.length - 4} more
                            </span>
                          )}
                        </div>
                      </div>
                    )}
                  </CardContent>
                </Card>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}