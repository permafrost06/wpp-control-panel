import axios, { AxiosError, InternalAxiosRequestConfig } from 'axios'

// Create axios instance
const api = axios.create()

// Flag to prevent multiple refresh attempts
let isRefreshing = false
let refreshPromise: Promise<string> | null = null

// Request interceptor - automatically add Authorization header
api.interceptors.request.use(
  (config: InternalAxiosRequestConfig) => {
    const token = localStorage.getItem('token')
    if (token && config.headers) {
      config.headers.Authorization = `Bearer ${token}`
    }
    return config
  },
  (error) => {
    return Promise.reject(error)
  }
)

// Response interceptor - handle 401 errors and refresh tokens
api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const originalRequest = error.config
    
    if (error.response?.status === 401 && originalRequest && !originalRequest.url?.includes('/auth/')) {
      // Prevent infinite loops by checking if we already tried to refresh
      if (isRefreshing) {
        // If we're already refreshing, wait for that to complete
        if (refreshPromise) {
          try {
            const newToken = await refreshPromise
            if (originalRequest.headers) {
              originalRequest.headers.Authorization = `Bearer ${newToken}`
            }
            return api.request(originalRequest)
          } catch (refreshError) {
            return Promise.reject(refreshError)
          }
        }
        return Promise.reject(error)
      }

      const refreshToken = localStorage.getItem('refresh_token')
      if (refreshToken) {
        isRefreshing = true
        refreshPromise = refreshAccessToken(refreshToken)
        
        try {
          const newToken = await refreshPromise
          
          // Update the original request with new token
          if (originalRequest.headers) {
            originalRequest.headers.Authorization = `Bearer ${newToken}`
          }
          
          // Retry the original request
          return api.request(originalRequest)
        } catch (refreshError) {
          // Refresh failed - logout user
          console.error('Token refresh failed:', refreshError)
          handleLogout()
          return Promise.reject(refreshError)
        } finally {
          isRefreshing = false
          refreshPromise = null
        }
      } else {
        // No refresh token available
        handleLogout()
      }
    }
    
    return Promise.reject(error)
  }
)

// Function to refresh access token
async function refreshAccessToken(refreshToken: string): Promise<string> {
  try {
    const response = await axios.post('/api/auth/refresh', {
      refresh_token: refreshToken
    })
    
    const { token, refresh_token: newRefreshToken } = response.data
    
    // Update stored tokens
    localStorage.setItem('token', token)
    localStorage.setItem('refresh_token', newRefreshToken)
    
    // Notify other parts of the app that tokens were refreshed
    window.dispatchEvent(new CustomEvent('tokenRefreshed', { 
      detail: { token, refresh_token: newRefreshToken } 
    }))
    
    return token
  } catch (error) {
    console.error('Failed to refresh token:', error)
    throw error
  }
}

// Function to handle logout
function handleLogout() {
  localStorage.removeItem('token')
  localStorage.removeItem('refresh_token')
  localStorage.removeItem('user')
  
  // Dispatch logout event
  window.dispatchEvent(new CustomEvent('logout'))
  
  // Redirect to login if we're not already there
  if (!window.location.pathname.includes('/login')) {
    window.location.href = '/'
  }
}

// Helper function to check if user is authenticated
export function isAuthenticated(): boolean {
  return !!localStorage.getItem('token')
}

// Helper function to get current user from localStorage
export function getCurrentUser() {
  const userStr = localStorage.getItem('user')
  if (userStr) {
    try {
      return JSON.parse(userStr)
    } catch (error) {
      console.error('Failed to parse user data:', error)
      return null
    }
  }
  return null
}

// Helper function for manual logout
export function logout() {
  handleLogout()
}

export default api