export async function api(path, options) {
  const response = await fetch(`/api${path}`, {
    headers: { 'content-type': 'application/json' },
    ...options,
  })
  const data = await response.json().catch(() => null)
  if (!response.ok) {
    const message = [data?.message].flat().filter(Boolean).join(', ')
    throw new Error(message || `Request failed (${response.status})`)
  }
  return data
}
