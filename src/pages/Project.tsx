import { useState, useEffect } from 'react'
import { Link, useParams, useNavigate } from 'react-router-dom'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { DropdownMenu, DropdownMenuItem } from '@/components/ui/dropdown-menu'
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

interface ProjectProps {
  user: User
  onLogout: () => void
}

export default function Project({ user, onLogout }: ProjectProps) {
  const { repo } = useParams<{ repo: string }>()
  const navigate = useNavigate()
  const [config, setConfig] = useState<RepoConfig | null>(null)
  const [deployments, setDeployments] = useState<Deployment[]>([])
  const [loading, setLoading] = useState(true)
  const [deletingDeploymentId, setDeletingDeploymentId] = useState<number | null>(null)
  const [ws, setWs] = useState<WebSocket | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!repo) {
      navigate('/')
      return
    }
    
    loadProjectData()
    connectWebSocket()
    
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
  }, [repo])

  useEffect(() => {
    return () => {
      if (ws) {
        ws.close()
      }
    }
  }, [ws])

  const loadProjectData = async () => {
    try {
      const [deploymentsRes, configsRes] = await Promise.all([
        api.get('/api/deployments'),
        api.get('/api/repo-configs')
      ])
      
      const allDeployments = deploymentsRes.data || []
      const allConfigs = configsRes.data || []
      
      // Filter deployments for this specific repo
      const projectDeployments = allDeployments.filter((d: Deployment) => d.repo === repo)
      setDeployments(projectDeployments)
      
      // Find config for this repo
      const projectConfig = allConfigs.find((c: RepoConfig) => c.repo === repo)
      setConfig(projectConfig || null)
      
    } catch (error) {
      console.error('Failed to load project data:', error)
      setError('Failed to load project data')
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
      case 'deployment_updated':
      case 'deployment_deleted':
      case 'config_created':
      case 'config_updated':
      case 'config_deleted':
        loadProjectData() // Refresh project data when anything changes
        break
    }
  }

  const handleLogout = () => {
    localStorage.removeItem('token')
    localStorage.removeItem('refresh_token')
    localStorage.removeItem('user')
    onLogout()
  }

  const handleDeleteDeployment = async (deploymentId: number, sitename: string) => {
    if (!confirm(`Are you sure you want to delete the deployment for "${sitename}"? This will permanently remove the site and all its data.`)) {
      return
    }

    setDeletingDeploymentId(deploymentId)
    setError('')

    try {
      await api.delete(`/api/deployments/${deploymentId}`)
      // The WebSocket will automatically refresh the data
    } catch (error: any) {
      console.error('Failed to delete deployment:', error)
      const errorMessage = error.response?.data?.error || 'Failed to delete deployment'
      setError(`Failed to delete deployment: ${errorMessage}`)
    } finally {
      setDeletingDeploymentId(null)
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-lg">Loading project...</div>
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
              <span className="text-gray-900 font-medium">{repo}</span>
            </div>
            <div className="flex items-center space-x-4">
              <a
                href={`https://github.com/${repo}`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-gray-600 hover:text-gray-800 transition-colors"
              >
                <Button variant="outline" size="sm">
                  View on GitHub
                </Button>
              </a>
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
        {error && (
          <div className="mb-4 p-4 bg-red-50 border border-red-200 rounded-md">
            <div className="text-sm text-red-800">{error}</div>
          </div>
        )}

        {/* Project Header */}
        <div className="mb-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-3">
              <h1 className="text-2xl font-bold text-gray-900">{repo}</h1>
              {config && (
                <Badge variant={config.build_mode === 'docker' ? 'default' : 'secondary'} className="text-sm">
                  {config.build_mode === 'docker' ? '🐳 Docker' : '⚙️ Workflow'}
                </Badge>
              )}
            </div>
            <div className="flex items-center space-x-3">
              {config ? (
                <Link to={`/project/${encodeURIComponent(repo!)}/config`}>
                  <Button variant="outline">
                    Project Configuration
                  </Button>
                </Link>
              ) : (
                <Link to="/new-project" state={{ repo }}>
                  <Button>Create Configuration</Button>
                </Link>
              )}
            </div>
          </div>
        </div>

        {/* Deployed Branches */}
        <Card>
          <CardHeader>
            <CardTitle>Deployed Branches</CardTitle>
            <CardDescription>
              {deployments.length} {deployments.length === 1 ? 'branch' : 'branches'} deployed
            </CardDescription>
          </CardHeader>
          <CardContent>
            {deployments.length === 0 ? (
              <div className="text-center py-8 text-gray-500">
                <p className="text-sm">No branches deployed yet</p>
                <p className="text-xs text-gray-400 mt-1">
                  Push to a branch to trigger a deployment
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {deployments.map((deployment) => (
                  <div key={deployment.id} className="flex items-center justify-between p-4 bg-gray-50 rounded-lg hover:bg-gray-100 transition-colors">
                    <div className="flex-1">
                      <div className="font-medium text-lg text-blue-600">
                        {deployment.branch}
                      </div>
                      <div className="text-sm text-gray-500 mt-1">
                        Deployed: {new Date(deployment.created_at).toLocaleDateString()}
                      </div>
                    </div>
                     <div className="flex items-center space-x-3">
                       <a
                         href={`https://github.com/${deployment.repo}/tree/${deployment.branch}`}
                         target="_blank"
                         rel="noopener noreferrer"
                         className="text-gray-600 hover:text-gray-800 transition-colors"
                       >
                         <Button variant="ghost" size="sm">
                           View Branch
                         </Button>
                       </a>
                       <a
                         href={`https://${deployment.sitename}.nshlog.com/wp-admin/`}
                         target="_blank"
                         rel="noopener noreferrer"
                         className="text-blue-600 hover:text-blue-800 transition-colors"
                       >
                         <Button variant="outline" size="sm">
                           WP Admin
                         </Button>
                       </a>
                       <DropdownMenu
                         trigger={
                           <Button
                             variant="ghost"
                             size="sm"
                             className="p-2"
                             disabled={deletingDeploymentId === deployment.id}
                           >
                             <span className="text-gray-600">
                               {deletingDeploymentId === deployment.id ? '⏳' : '⋮'}
                             </span>
                           </Button>
                         }
                       >
                         <DropdownMenuItem
                           onClick={() => handleDeleteDeployment(deployment.id, deployment.sitename)}
                           className="text-red-600 hover:text-red-700 hover:bg-red-50"
                         >
                           {deletingDeploymentId === deployment.id ? 'Deleting...' : 'Delete Deployment'}
                         </DropdownMenuItem>
                       </DropdownMenu>
                     </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}