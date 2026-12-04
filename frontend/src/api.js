import { API_URL } from '../../shared/config.js'

export async function api(path, options = {}) {
  const token = localStorage.getItem('sessionToken')
  const baseHeaders =
    options.body instanceof FormData
      ? {}
      : { 'content-type': 'application/json' }
  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    headers: {
      ...baseHeaders,
      ...(token && { authorization: `Bearer ${token}` }),
      ...options.headers,
    },
  })
  const data = await response.json().catch(() => null)
  if (!response.ok) {
    const message = [data?.message].flat().filter(Boolean).join(', ')
    throw new Error(message || `Request failed (${response.status})`)
  }
  return data
}
