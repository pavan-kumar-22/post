/**
 * Where the backend is. In development Vite forwards /api to it. For a
 * deployment build set VITE_API_URL, for example https://api.example.com
 */
export const API_URL = import.meta.env?.VITE_API_URL || '/api'

/** A stored photo ("/files/...") as an address the browser can open. */
export const fileUrl = (url) =>
  url?.startsWith('/files/') ? `${API_URL}${url}` : url
