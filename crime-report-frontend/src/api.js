import { supabase } from './supabaseClient'

const API_URL = 'http://127.0.0.1:8000'

export const apiRequest = async (endpoint, options = {}) => {
  const {
    data: { session },
    error
  } = await supabase.auth.getSession()

  if (error) throw error

  if (!session?.access_token) {
    throw new Error('Please login first')
  }

  const response = await fetch(`${API_URL}${endpoint}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...options.headers,
      Authorization: `Bearer ${session.access_token}`
    }
  })

  const result = await response.json()

  if (!response.ok) {
    throw new Error(result.detail || 'API request failed')
  }

  return result
}