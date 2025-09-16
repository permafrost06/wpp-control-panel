import { useState, useEffect } from 'react'
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom'
import Login from './pages/Login'
import Dashboard from './pages/Dashboard'
import Project from './pages/Project'
import ProjectConfig from './pages/ProjectConfig'
import RepoConfigForm from './pages/RepoConfigForm'
import { getCurrentUser, isAuthenticated } from './lib/api'

interface User {
  id: number
  username: string
  role: string
}

function App() {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    // Check if user is already logged in
    if (isAuthenticated()) {
      const userData = getCurrentUser()
      if (userData) {
        setUser(userData)
      }
    }

    setLoading(false)
  }, [])

  useEffect(() => {
    // Listen for logout events from the API interceptor
    const handleLogoutEvent = () => {
      setUser(null)
    }

    // Listen for token refresh events to update user data if needed
    const handleTokenRefresh = () => {
      const userData = getCurrentUser()
      if (userData) {
        setUser(userData)
      }
    }

    window.addEventListener('logout', handleLogoutEvent)
    window.addEventListener('tokenRefreshed', handleTokenRefresh)

    return () => {
      window.removeEventListener('logout', handleLogoutEvent)
      window.removeEventListener('tokenRefreshed', handleTokenRefresh)
    }
  }, [])

  const handleLogin = (userData: User) => {
    setUser(userData)
  }

  const handleLogout = () => {
    localStorage.removeItem('token')
    localStorage.removeItem('refresh_token')
    localStorage.removeItem('user')
    setUser(null)
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-lg">Loading...</div>
      </div>
    )
  }

  if (!user) {
    return <Login onLogin={handleLogin} />
  }

  return (
    <Router>
      <Routes>
        <Route path="/" element={<Dashboard user={user} onLogout={handleLogout} />} />
        <Route path="/project/:repo" element={<Project user={user} onLogout={handleLogout} />} />
        <Route path="/project/:repo/config" element={<ProjectConfig user={user} onLogout={handleLogout} />} />
        <Route path="/new-project" element={<RepoConfigForm user={user} onLogout={handleLogout} />} />
        <Route path="/edit-project/:id" element={<RepoConfigForm user={user} onLogout={handleLogout} />} />
        <Route path="*" element={<Navigate to="/" />} />
      </Routes>
    </Router>
  )
}

export default App