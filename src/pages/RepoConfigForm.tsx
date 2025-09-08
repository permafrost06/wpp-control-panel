import { useState, useEffect } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
import axios from 'axios'

interface User {
  id: number
  username: string
  role: string
}

interface RepoZip {
  id: number
  repo_config_id: number
  zip_path: string
  created_at: string
}

interface RepoConfig {
  id: number
  repo: string
  custom_script: string
  wpcli_commands: string
  created_at: string
  repo_zips: RepoZip[]
}

interface RepoConfigFormProps {
  user: User
  onLogout: () => void
}

export default function RepoConfigForm({ user, onLogout }: RepoConfigFormProps) {
  const navigate = useNavigate()
  const { id } = useParams()
  const isEditing = !!id
  
  const [config, setConfig] = useState<RepoConfig | null>(null)
  const [formData, setFormData] = useState({
    repo: '',
    custom_script: '',
    wpcli_commands: '',
    repo_zips: [] as string[]
  })
  const [newZipPath, setNewZipPath] = useState('')
  const [loading, setLoading] = useState(isEditing)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (isEditing && id) {
      loadConfig(parseInt(id))
    }
  }, [id, isEditing])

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

  const loadConfig = async (configId: number) => {
    try {
      const token = localStorage.getItem('token')
      const response = await axios.get('/api/repo-configs', {
        headers: { Authorization: `Bearer ${token}` }
      })
      
      const configs = response.data || []
      const foundConfig = configs.find((c: RepoConfig) => c.id === configId)
      
      if (foundConfig) {
        setConfig(foundConfig)
        setFormData({
          repo: foundConfig.repo,
          custom_script: foundConfig.custom_script,
          wpcli_commands: foundConfig.wpcli_commands,
          repo_zips: foundConfig.repo_zips?.map((zip: RepoZip) => zip.zip_path) || []
        })
      } else {
        setError('Configuration not found')
      }
    } catch (error) {
      console.error('Failed to load config:', error)
      setError('Failed to load configuration')
    } finally {
      setLoading(false)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setSaving(true)

    try {
      const token = localStorage.getItem('token')
      const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }
      const dataToSubmit = {
        ...formData,
        repo: formData.repo.toLowerCase()
      }

      if (isEditing && config) {
        // Update existing config
        await axios.put(`/api/repo-configs/${config.id}`, dataToSubmit, { headers })
      } else {
        // Create new config
        await axios.post('/api/repo-configs', dataToSubmit, { headers })
      }

      // Navigate back to repo configs page
      navigate('/repo-configs')
    } catch (error: any) {
      setError(error.response?.data?.error || 'Failed to save configuration')
    } finally {
      setSaving(false)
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
        <div className="text-lg">Loading configuration...</div>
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
              <h1 className="text-2xl font-bold text-gray-900">
                {isEditing ? 'Edit Repository Configuration' : 'Add Repository Configuration'}
              </h1>
            </div>
            <div className="flex items-center space-x-4">
              <Link to="/repo-configs">
                <Button variant="outline">Back to Configs</Button>
              </Link>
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
      <div className="max-w-4xl mx-auto py-6 sm:px-6 lg:px-8">
        {error && (
          <div className="mb-6 p-4 bg-red-50 border border-red-200 rounded-md">
            <div className="text-sm text-red-800">{error}</div>
          </div>
        )}

        <Card>
          <CardHeader>
            <CardTitle>
              {isEditing ? `Edit Configuration for ${config?.repo}` : 'New Repository Configuration'}
            </CardTitle>
            <CardDescription>
              {isEditing 
                ? 'Update the custom script and WP-CLI commands for this repository'
                : 'Configure custom scripts and WP-CLI commands for a new repository'
              }
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-6">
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
                <label htmlFor="custom_script" className="block text-sm font-medium text-gray-700 mb-2">
                  Custom Script
                </label>
                <Textarea
                  id="custom_script"
                  value={formData.custom_script}
                  onChange={(e) => setFormData({ ...formData, custom_script: e.target.value })}
                  placeholder="Enter custom build/deployment script...
                  
Example:
#!/bin/bash
npm install
npm run build
composer install --no-dev"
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
                  placeholder="Enter WP-CLI commands (one per line)...

Example:
wp plugin activate my-plugin
wp theme activate my-theme
wp option update blogname 'My Site'
wp rewrite flush"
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
                      placeholder="Enter zip file path (e.g., /path/to/file.zip)..."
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

              {/* Form Actions */}
              <div className="flex justify-end space-x-4 pt-6 border-t">
                <Link to="/repo-configs">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={saving}
                  >
                    Cancel
                  </Button>
                </Link>
                <Button
                  type="submit"
                  disabled={saving}
                >
                  {saving ? (
                    <>
                      <span className="animate-spin mr-2">⏳</span>
                      {isEditing ? 'Updating...' : 'Creating...'}
                    </>
                  ) : (
                    <>
                      {isEditing ? 'Update Configuration' : 'Create Configuration'}
                    </>
                  )}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        {/* Help Section */}
        <Card className="mt-6">
          <CardHeader>
            <CardTitle className="text-lg">Help & Examples</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <h4 className="font-medium text-gray-900 mb-2">Custom Script Tips:</h4>
              <ul className="text-sm text-gray-600 space-y-1 list-disc list-inside">
                <li>Use absolute paths when possible</li>
                <li>Scripts should be idempotent (safe to run multiple times)</li>
                <li>Exit with non-zero status code on errors</li>
                <li>Use environment variables for sensitive data</li>
              </ul>
            </div>
            
            <div>
              <h4 className="font-medium text-gray-900 mb-2">Repository Zip Files:</h4>
              <ul className="text-sm text-gray-600 space-y-1 list-disc list-inside">
                <li>Specify absolute paths to ZIP files containing repository code</li>
                <li>Each path should point to a valid ZIP file accessible during deployment</li>
                <li>Multiple ZIP files can be specified for complex deployments</li>
                <li>Example: <code className="bg-gray-100 px-1 rounded">/path/to/backup/repo-v1.0.zip</code></li>
              </ul>
            </div>
            
            <div>
              <h4 className="font-medium text-gray-900 mb-2">Common WP-CLI Commands:</h4>
              <ul className="text-sm text-gray-600 space-y-1 list-disc list-inside">
                <li><code className="bg-gray-100 px-1 rounded">wp cache flush</code> - Clear all caches</li>
                <li><code className="bg-gray-100 px-1 rounded">wp rewrite flush</code> - Update permalink structure</li>
                <li><code className="bg-gray-100 px-1 rounded">wp plugin activate plugin-name</code> - Activate a plugin</li>
                <li><code className="bg-gray-100 px-1 rounded">wp theme activate theme-name</code> - Activate a theme</li>
              </ul>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}