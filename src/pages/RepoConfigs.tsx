import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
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
  // Docker-specific fields
  custom_script?: string
  zip_paths?: string[]
  // Workflow-specific fields
  workflow_name?: string
  artifact_names?: string[]
}

interface RepoConfigsProps {
  user: User
  onLogout: () => void
}

export default function RepoConfigs({ user, onLogout }: RepoConfigsProps) {
  const [configs, setConfigs] = useState<RepoConfig[]>([])
  const [selectedConfig, setSelectedConfig] = useState<RepoConfig | null>(null)
  const [isEditing, setIsEditing] = useState(false)
  const [formData, setFormData] = useState({
    repo: '',
    build_mode: 'docker' as string,
    custom_script: '',
    wpcli_commands: '',
    repo_zips: [] as string[],
    workflow_name: '',
    artifact_names: [] as string[]
  })
  const [newZipPath, setNewZipPath] = useState('')
  const [newArtifactName, setNewArtifactName] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [wsConnected, setWsConnected] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    loadConfigs()
    connectWebSocket()

    // Listen for token refresh events and reconnect WebSocket
    const handleTokenRefresh = () => {
      console.log('Token refreshed, reconnecting WebSocket...')
      connectWebSocket()
    }

    window.addEventListener('tokenRefreshed', handleTokenRefresh)

    return () => {
      window.removeEventListener('tokenRefreshed', handleTokenRefresh)
    }
  }, [])

  useEffect(() => {
    if (configs.length > 0 && !selectedConfig) {
      setSelectedConfig(configs[0])
    }
  }, [configs, selectedConfig])

  const loadConfigs = async () => {
    try {
      const response = await api.get('/api/repo-configs')
      setConfigs(response.data || [])
    } catch (error) {
      console.error('Failed to load configs:', error)
      setError('Failed to load repository configurations')
    } finally {
      setLoading(false)
    }
  }

  const connectWebSocket = () => {
    const token = localStorage.getItem('token')
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
    const host = window.location.host
    const ws = new WebSocket(`${protocol}//${host}/ws?token=${encodeURIComponent(token || '')}`)

    ws.onopen = () => setWsConnected(true)
    ws.onclose = () => {
      setWsConnected(false)
      setTimeout(connectWebSocket, 3000)
    }

    ws.onmessage = (event) => {
      try {
        const message = JSON.parse(event.data)
        handleWebSocketMessage(message)
      } catch (error) {
        console.error('WebSocket message error:', error)
      }
    }
  }

  const handleWebSocketMessage = (message: any) => {
    switch (message.type) {
      case 'config_created':
        setConfigs(prev => [message.data, ...prev])
        break
      case 'config_updated':
        setConfigs(prev => prev.map(c => c.id === message.data.id ? message.data : c))
        // Update selectedConfig if it matches the updated config
        if (selectedConfig?.id === message.data.id) {
          setSelectedConfig(message.data)
        }
        break
      case 'config_deleted':
        setConfigs(prev => prev.filter(c => c.id !== message.data.id))
        // Clear selectedConfig if it was the deleted one
        if (selectedConfig?.id === message.data.id) {
          setSelectedConfig(null)
        }
        break
    }
  }

  const handleEdit = (config: RepoConfig) => {
    setFormData({
      repo: config.repo,
      build_mode: config.build_mode,
      custom_script: config.custom_script || '',
      wpcli_commands: config.wpcli_commands,
      repo_zips: config.zip_paths || [],
      workflow_name: config.workflow_name || '',
      artifact_names: config.artifact_names || []
    })
    setIsEditing(true)
  }

  const handleCancelEdit = () => {
    setIsEditing(false)
    setFormData({ 
      repo: '', 
      build_mode: 'docker', 
      custom_script: '', 
      wpcli_commands: '', 
      repo_zips: [],
      workflow_name: '',
      artifact_names: []
    })
    setNewZipPath('')
    setNewArtifactName('')
    setError('')
  }

  const addZipPath = () => {
    const trimmedPath = newZipPath.trim()
    if (trimmedPath && !formData.repo_zips.includes(trimmedPath)) {
      setFormData({
        ...formData,
        repo_zips: [...formData.repo_zips, trimmedPath]
      })
      setNewZipPath('')
    }
  }

  const removeZipPath = (pathToRemove: string) => {
    setFormData({
      ...formData,
      repo_zips: formData.repo_zips.filter(path => path !== pathToRemove)
    })
  }

  const handleZipPathKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      addZipPath()
    }
  }

  const addArtifactName = () => {
    const trimmedName = newArtifactName.trim()
    if (trimmedName && !formData.artifact_names.includes(trimmedName)) {
      setFormData({
        ...formData,
        artifact_names: [...formData.artifact_names, trimmedName]
      })
      setNewArtifactName('')
    }
  }

  const removeArtifactName = (nameToRemove: string) => {
    setFormData({
      ...formData,
      artifact_names: formData.artifact_names.filter(name => name !== nameToRemove)
    })
  }

  const handleArtifactNameKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      addArtifactName()
    }
  }

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedConfig) return

    setError('')
    setSaving(true)

    try {
      const dataToSubmit = {
        ...formData,
        repo: formData.repo.toLowerCase()
      }
      const response = await api.put(`/api/repo-configs/${selectedConfig.id}`, dataToSubmit)
      
      // Update the selected config with the response data
      const updatedConfig = response.data
      setSelectedConfig(updatedConfig)
      setIsEditing(false)
    } catch (error: any) {
      setError(error.response?.data?.error || 'Failed to update configuration')
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async (config: RepoConfig) => {
    if (!confirm(`Are you sure you want to delete the configuration for ${config.repo}?`)) {
      return
    }

    try {
      await api.delete(`/api/repo-configs/${config.id}`)
      if (selectedConfig?.id === config.id) {
        setSelectedConfig(null)
        setIsEditing(false)
      }
    } catch (error: any) {
      setError(error.response?.data?.error || 'Failed to delete configuration')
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
            <div className="flex items-center space-x-4">
              <h1 className="text-2xl font-bold text-gray-900">Repository Configurations</h1>
              <div 
                className={`w-3 h-3 rounded-full ${wsConnected ? 'bg-green-500' : 'bg-red-500'}`}
                title={wsConnected ? 'Connected' : 'Disconnected'}
              />
            </div>
            <div className="flex items-center space-x-4">
              <Link to="/">
                <Button variant="outline">Dashboard</Button>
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
        {error && (
          <div className="mb-4 p-4 bg-red-50 border border-red-200 rounded-md">
            <div className="text-sm text-red-800">{error}</div>
          </div>
        )}

        {configs.length === 0 ? (
          <div className="text-center py-8 text-gray-500">
            <p className="mb-4">No repository configurations yet.</p>
            <p className="text-sm text-gray-400 mb-4">
              Create your first configuration to get started with custom deployment scripts.
            </p>
            <Link to="/repo-configs/new">
              <Button variant="outline">
                Add Your First Configuration
              </Button>
            </Link>
          </div>
        ) : (
          <div className="flex gap-6">
            {/* Left Sidebar - Repository List */}
            <div className="w-80 flex flex-col">
              <Card className="flex-1">
                <CardHeader className="pb-3">
                  <div className="flex justify-between items-center">
                    <CardTitle className="text-lg">Repositories ({configs.length})</CardTitle>
                  </div>
                  <Link to="/repo-configs/new" className="w-full">
                    <Button className="w-full">
                      Add New Configuration
                    </Button>
                  </Link>
                </CardHeader>
                <CardContent className="p-0">
                  <div className="space-y-1">
                    {configs.map((config) => (
                      <button
                        key={config.id}
                        onClick={() => setSelectedConfig(config)}
                        className={`w-full text-left p-3 hover:bg-gray-50 transition-colors border-b ${
                          selectedConfig?.id === config.id ? 'bg-blue-50 border-l-4 border-l-blue-500' : ''
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <div className="font-medium text-gray-900">{config.repo}</div>
                          <Badge variant={config.build_mode === 'docker' ? 'default' : 'secondary'} className="text-xs">
                            {config.build_mode === 'docker' ? '🐳 Docker' : '⚙️ Workflow'}
                          </Badge>
                        </div>
                      </button>
                    ))}
                  </div>
                </CardContent>
              </Card>
            </div>

            {/* Right Panel - Configuration Details or Edit Form */}
            <div className="flex-1">
              {selectedConfig ? (
                <Card className="h-full">
                  <CardHeader>
                    <div className="flex justify-between items-start">
                      <div>
                        <CardTitle className="text-xl">{selectedConfig.repo}</CardTitle>
                        <CardDescription>
                          {isEditing ? 'Edit Configuration' : `Created ${new Date(selectedConfig.created_at).toLocaleDateString()}`}
                        </CardDescription>
                      </div>
                      {!isEditing && (
                        <div className="flex space-x-2">
                          <Button variant="outline" onClick={() => handleEdit(selectedConfig)}>
                            Edit
                          </Button>
                          <Button
                            variant="destructive"
                            onClick={() => handleDelete(selectedConfig)}
                          >
                            Delete
                          </Button>
                        </div>
                      )}
                    </div>
                  </CardHeader>
                  <CardContent>
                    {isEditing ? (
                      /* Edit Form */
                      <form onSubmit={handleSaveEdit} className="space-y-6">
                        <div>
                          <label htmlFor="repo" className="block text-sm font-medium text-gray-700 mb-2">
                            Repository Name *
                          </label>
                          <Input
                            id="repo"
                            type="text"
                            value={formData.repo}
                            onChange={(e) => setFormData({ ...formData, repo: e.target.value })}
                            placeholder="e.g., username/repository-name"
                            required
                          />
                           <p className="mt-1 text-xs text-gray-500">
                             Repository name will be converted to lowercase
                           </p>
                         </div>

                         <div>
                           <label htmlFor="build_mode" className="block text-sm font-medium text-gray-700 mb-2">
                             Build Mode *
                           </label>
                           <select
                             id="build_mode"
                             value={formData.build_mode}
                             onChange={(e) => setFormData({ ...formData, build_mode: e.target.value })}
                             className="w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                             required
                           >
                             <option value="docker">🐳 Docker Build</option>
                             <option value="github_workflow">⚙️ GitHub Workflow</option>
                           </select>
                           <p className="mt-1 text-xs text-gray-500">
                             Choose how deployments are triggered and built
                           </p>
                         </div>

                         {/* Docker Build Fields */}
                         {formData.build_mode === 'docker' && (
                           <>
                             <div>
                               <label htmlFor="custom_script" className="block text-sm font-medium text-gray-700 mb-2">
                                 Custom Script
                               </label>
                          <Textarea
                            id="custom_script"
                            value={formData.custom_script}
                            onChange={(e) => setFormData({ ...formData, custom_script: e.target.value })}
                            placeholder="Enter custom build/deployment script..."
                            rows={8}
                            className="font-mono text-sm"
                          />
                          <p className="mt-1 text-xs text-gray-500">
                            Optional. This script will be executed during the deployment process.
                          </p>
                        </div>

                        <div>
                          <label htmlFor="wpcli_commands" className="block text-sm font-medium text-gray-700 mb-2">
                            WP-CLI Commands
                          </label>
                          <Textarea
                            id="wpcli_commands"
                            value={formData.wpcli_commands}
                            onChange={(e) => setFormData({ ...formData, wpcli_commands: e.target.value })}
                            placeholder="Enter WP-CLI commands (one per line)..."
                            rows={8}
                            className="font-mono text-sm"
                          />
                          <p className="mt-1 text-xs text-gray-500">
                            Optional. These WP-CLI commands will be executed after deployment.
                          </p>
                        </div>

                        <div>
                          <label htmlFor="repo_zips" className="block text-sm font-medium text-gray-700 mb-2">
                            Repository Zip Files *
                          </label>
                          <div className="space-y-3">
                            <div className="flex gap-2">
                              <Input
                                id="repo_zips"
                                type="text"
                                value={newZipPath}
                                onChange={(e) => setNewZipPath(e.target.value)}
                                onKeyDown={handleZipPathKeyDown}
                                placeholder="Enter zip file path..."
                                className="flex-1"
                              />
                              <Button
                                type="button"
                                onClick={addZipPath}
                                variant="outline"
                                disabled={!newZipPath.trim()}
                              >
                                Add
                              </Button>
                            </div>
                            
                            {formData.repo_zips.length > 0 && (
                              <div className="flex flex-wrap gap-2">
                                {formData.repo_zips.map((zipPath, index) => (
                                  <Badge
                                    key={index}
                                    variant="secondary"
                                    className="flex items-center gap-1"
                                  >
                                    <span className="font-mono text-xs">{zipPath}</span>
                                    <button
                                      type="button"
                                      onClick={() => removeZipPath(zipPath)}
                                      className="ml-1 hover:text-red-600"
                                    >
                                      ×
                                    </button>
                                  </Badge>
                                ))}
                              </div>
                            )}
                          </div>
                           <p className="mt-1 text-xs text-gray-500">
                             At least one zip file path is required. Press Enter or click Add to include each path.
                           </p>
                         </div>
                         </>
                         )}

                         {/* GitHub Workflow Fields */}
                         {formData.build_mode === 'github_workflow' && (
                           <>
                             <div>
                               <label htmlFor="workflow_name" className="block text-sm font-medium text-gray-700 mb-2">
                                 Workflow Name
                               </label>
                               <Input
                                 id="workflow_name"
                                 type="text"
                                 value={formData.workflow_name}
                                 onChange={(e) => setFormData({ ...formData, workflow_name: e.target.value })}
                                 placeholder="e.g., Build Plugin (optional)"
                               />
                               <p className="mt-1 text-xs text-gray-500">
                                 Optional. Leave empty to process any successful workflow.
                               </p>
                             </div>

                             <div>
                               <label htmlFor="artifact_names" className="block text-sm font-medium text-gray-700 mb-2">
                                 Artifact Names *
                               </label>
                               <div className="space-y-3">
                                 <div className="flex gap-2">
                                   <Input
                                     id="artifact_names"
                                     type="text"
                                     value={newArtifactName}
                                     onChange={(e) => setNewArtifactName(e.target.value)}
                                     onKeyDown={handleArtifactNameKeyDown}
                                     placeholder="Enter artifact name..."
                                     className="flex-1"
                                   />
                                   <Button
                                     type="button"
                                     onClick={addArtifactName}
                                     variant="outline"
                                     disabled={!newArtifactName.trim()}
                                   >
                                     Add
                                   </Button>
                                 </div>
                                 
                                 {formData.artifact_names.length > 0 && (
                                   <div className="flex flex-wrap gap-2">
                                     {formData.artifact_names.map((artifactName, index) => (
                                       <Badge
                                         key={index}
                                         variant="secondary"
                                         className="flex items-center gap-1"
                                       >
                                         <span className="font-mono text-xs">{artifactName}</span>
                                         <button
                                           type="button"
                                           onClick={() => removeArtifactName(artifactName)}
                                           className="ml-1 hover:text-red-600"
                                         >
                                           ×
                                         </button>
                                       </Badge>
                                     ))}
                                   </div>
                                 )}
                               </div>
                               <p className="mt-1 text-xs text-gray-500">
                                 At least one artifact name is required. Press Enter or click Add to include each name.
                               </p>
                             </div>

                             <div>
                               <label htmlFor="wpcli_commands" className="block text-sm font-medium text-gray-700 mb-2">
                                 WP-CLI Commands
                               </label>
                               <Textarea
                                 id="wpcli_commands"
                                 value={formData.wpcli_commands}
                                 onChange={(e) => setFormData({ ...formData, wpcli_commands: e.target.value })}
                                 placeholder="Enter WP-CLI commands (one per line)..."
                                 rows={8}
                                 className="font-mono text-sm"
                               />
                               <p className="mt-1 text-xs text-gray-500">
                                 Optional. These WP-CLI commands will be executed after deployment.
                               </p>
                             </div>
                           </>
                         )}

                         {/* Form Actions */}
                        <div className="flex justify-end space-x-4 pt-6 border-t">
                          <Button
                            type="button"
                            variant="outline"
                            onClick={handleCancelEdit}
                            disabled={saving}
                          >
                            Cancel
                          </Button>
                          <Button
                            type="submit"
                            disabled={saving}
                          >
                            {saving ? (
                              <>
                                <span className="animate-spin mr-2">⏳</span>
                                Updating...
                              </>
                            ) : (
                              'Update Configuration'
                            )}
                          </Button>
                        </div>
                      </form>
                    ) : (
                       /* Configuration Details */
                       <div className="space-y-6">
                         {/* Build Mode Section */}
                         <div>
                           <h3 className="text-lg font-medium text-gray-900 mb-3">Build Mode</h3>
                           <div className="bg-gray-50 p-4 rounded-md">
                             <Badge variant={selectedConfig.build_mode === 'docker' ? 'default' : 'secondary'} className="text-sm">
                               {selectedConfig.build_mode === 'docker' ? '🐳 Docker Build' : '⚙️ GitHub Workflow'}
                             </Badge>
                           </div>
                         </div>

                         {/* Docker Build Configuration */}
                         {selectedConfig.build_mode === 'docker' && (
                           <>
                             {/* Custom Script Section */}
                        <div>
                          <h3 className="text-lg font-medium text-gray-900 mb-3">Custom Script</h3>
                          {selectedConfig.custom_script ? (
                            <div className="bg-gray-50 p-4 rounded-md">
                              <pre className="text-sm text-gray-700 whitespace-pre-wrap font-mono">
                                {selectedConfig.custom_script}
                              </pre>
                            </div>
                          ) : (
                            <div className="bg-gray-50 p-4 rounded-md text-gray-500 text-center">
                              No custom script configured
                            </div>
                          )}
                         </div>

                         {/* Repository Zip Files Section */}
                             <div>
                               <h3 className="text-lg font-medium text-gray-900 mb-3">Repository Zip Files</h3>
                               {selectedConfig.zip_paths && selectedConfig.zip_paths.length > 0 ? (
                                 <div className="bg-gray-50 p-4 rounded-md">
                                   <div className="flex flex-wrap gap-2">
                                     {selectedConfig.zip_paths.map((zipPath, index) => (
                                       <Badge
                                         key={index}
                                         variant="outline"
                                         className="font-mono text-xs"
                                       >
                                         {zipPath}
                                       </Badge>
                                     ))}
                                   </div>
                                 </div>
                               ) : (
                                 <div className="bg-gray-50 p-4 rounded-md text-gray-500 text-center">
                                   No zip files configured
                                 </div>
                               )}
                             </div>
                         </>
                         )}

                         {/* GitHub Workflow Configuration */}
                         {selectedConfig.build_mode === 'github_workflow' && (
                           <>
                             {/* Workflow Name Section */}
                             <div>
                               <h3 className="text-lg font-medium text-gray-900 mb-3">Workflow Name</h3>
                               {selectedConfig.workflow_name ? (
                                 <div className="bg-gray-50 p-4 rounded-md">
                                   <span className="text-sm text-gray-700 font-mono">
                                     {selectedConfig.workflow_name}
                                   </span>
                                 </div>
                               ) : (
                                 <div className="bg-gray-50 p-4 rounded-md text-gray-500 text-center">
                                   Any workflow (no specific name filter)
                                 </div>
                               )}
                             </div>

                             {/* Artifact Names Section */}
                             <div>
                               <h3 className="text-lg font-medium text-gray-900 mb-3">Artifact Names</h3>
                               {selectedConfig.artifact_names && selectedConfig.artifact_names.length > 0 ? (
                                 <div className="bg-gray-50 p-4 rounded-md">
                                   <div className="flex flex-wrap gap-2">
                                     {selectedConfig.artifact_names.map((artifactName, index) => (
                                       <Badge
                                         key={index}
                                         variant="outline"
                                         className="font-mono text-xs"
                                       >
                                         {artifactName}
                                       </Badge>
                                     ))}
                                   </div>
                                 </div>
                               ) : (
                                 <div className="bg-gray-50 p-4 rounded-md text-gray-500 text-center">
                                   No artifact names configured
                                 </div>
                               )}
                             </div>
                           </>
                         )}

                         {/* WP-CLI Commands Section (for both modes) */}
                         <div>
                           <h3 className="text-lg font-medium text-gray-900 mb-3">WP-CLI Commands</h3>
                           {selectedConfig.wpcli_commands ? (
                             <div className="bg-gray-50 p-4 rounded-md">
                               <pre className="text-sm text-gray-700 whitespace-pre-wrap font-mono">
                                 {selectedConfig.wpcli_commands}
                               </pre>
                             </div>
                           ) : (
                             <div className="bg-gray-50 p-4 rounded-md text-gray-500 text-center">
                               No WP-CLI commands configured
                             </div>
                           )}
                         </div>
                       </div>
                    )}
                  </CardContent>
                </Card>
              ) : (
                <Card className="h-full flex items-center justify-center">
                  <CardContent>
                    <div className="text-center text-gray-500">
                      <p>Select a repository from the sidebar to view its configuration</p>
                    </div>
                  </CardContent>
                </Card>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
