import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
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



interface DashboardProps {
  user: User
  onLogout: () => void
}

export default function Dashboard({ user, onLogout }: DashboardProps) {
  const [deployments, setDeployments] = useState<Deployment[]>([])
  const [wsConnected, setWsConnected] = useState(false)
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
      const deploymentsRes = await api.get('/api/deployments')
      setDeployments(deploymentsRes.data || [])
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
      setWsConnected(true)
      console.log('WebSocket connected')
    }

    websocket.onclose = (event) => {
      setWsConnected(false)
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
        break
      case 'deployment_updated':
        setDeployments(prev => prev.map(d => d.id === message.data.id ? message.data : d))
        break
      case 'deployment_deleted':
        setDeployments(prev => prev.filter(d => d.id !== message.data.id))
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
            <div className="flex items-center">
              <h1 className="text-2xl font-bold text-gray-900">WPP Deployer Control Panel</h1>
              <div 
                className={`ml-4 w-3 h-3 rounded-full ${wsConnected ? 'bg-green-500' : 'bg-red-500'}`}
                title={wsConnected ? 'Connected' : 'Disconnected'}
              />
            </div>
            <div className="flex items-center space-x-4">
              <Link to="/repo-configs">
                <Button variant="outline">Manage Configs</Button>
              </Link>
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
              <CardTitle>Deployments</CardTitle>
              <CardDescription>Active deployments</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{deployments.length}</div>
              <p className="text-xs text-muted-foreground">
                {deployments.length === 1 ? 'deployment' : 'deployments'} configured
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>System Status</CardTitle>
              <CardDescription>Real-time connection</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">
                {wsConnected ? 'Online' : 'Offline'}
              </div>
              <p className="text-xs text-muted-foreground">
                WebSocket connection status
              </p>
            </CardContent>
          </Card>
        </div>

        {/* All Deployments */}
        <Card>
          <CardHeader>
            <CardTitle>All Deployments</CardTitle>
            <CardDescription>Click on a deployment to access its WordPress admin panel</CardDescription>
          </CardHeader>
          <CardContent>
            {deployments.length === 0 ? (
              <p className="text-muted-foreground text-center py-8">No deployments yet</p>
            ) : (
              <div className="space-y-3">
                {deployments.map((deployment) => (
                  <div key={deployment.id} className="flex items-center justify-between p-4 bg-gray-50 rounded-lg hover:bg-gray-100 transition-colors">
                    <div className="flex-1">
                      <div className="font-bold text-lg text-gray-900">{deployment.repo}</div>
                      <div className="font-medium text-md text-blue-600 mt-1">
                        {deployment.branch}
                      </div>
                      <div className="text-xs text-gray-500 mt-2">
                        Created: {new Date(deployment.created_at).toLocaleDateString()}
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
                          GitHub
                        </Button>
                      </a>
                      <a
                        href={`https://${deployment.sitename}.nshlog.com/wp-admin/`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-blue-600 hover:text-blue-800 transition-colors"
                      >
                        <Button variant="outline" size="sm">
                          Open WP Admin
                        </Button>
                      </a>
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