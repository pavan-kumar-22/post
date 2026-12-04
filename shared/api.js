import { useCallback, useEffect, useState } from 'react'
import { API_URL } from './config.js'

export { API_URL, fileUrl } from './config.js'

const TOKEN = 'sessionToken'
export const getToken = () => localStorage.getItem(TOKEN)
export const setToken = (token) =>
  token ? localStorage.setItem(TOKEN, token) : localStorage.removeItem(TOKEN)

const authorization = () => {
  const token = getToken()
  return token ? { authorization: `Bearer ${token}` } : {}
}

/** Calls the backend. `body` is sent as JSON; `form` as a file upload. */
export async function call(path, { body, form, method } = {}) {
  const response = await fetch(`${API_URL}${path}`, {
    method: method ?? (body || form ? 'POST' : 'GET'),
    headers: {
      ...authorization(),
      ...(body && { 'content-type': 'application/json' }),
    },
    body: form ?? (body && JSON.stringify(body)),
  })
  const data = await response.json().catch(() => null)
  if (!response.ok) {
    const message = [data?.message].flat().filter(Boolean).join(', ')
    const error = new Error(message || `Request failed (${response.status})`)
    error.status = response.status
    throw error
  }
  return data
}

/** Loads `path`; `reload` fetches it again. */
export function useData(path) {
  const [state, setState] = useState({})
  const [version, setVersion] = useState(0)

  useEffect(() => {
    let cancelled = false
    call(path)
      .then((data) => !cancelled && setState({ path, data }))
      .catch((err) => !cancelled && setState({ path, error: err.message }))
    return () => {
      cancelled = true
    }
  }, [path, version])

  const reload = useCallback(() => setVersion((n) => n + 1), [])
  // Never show the answer of a previous address.
  const current = state.path === path ? state : {}
  return { data: current.data, error: current.error, reload }
}

/** Phone photos are large: make them smaller before sending. */
async function shrink(file, longest = 1600) {
  const image = await createImageBitmap(file).catch(() => null)
  if (!image) return file
  const scale = Math.min(1, longest / Math.max(image.width, image.height))
  if (scale === 1 && file.size < 600_000) return file
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(image.width * scale)
  canvas.height = Math.round(image.height * scale)
  const context = canvas.getContext('2d')
  // JPEG has no transparency: put white behind.
  context.fillStyle = '#fff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.drawImage(image, 0, 0, canvas.width, canvas.height)
  const blob = await new Promise((resolve) =>
    canvas.toBlob(resolve, 'image/jpeg', 0.85),
  )
  return blob ? new File([blob], 'photo.jpg', { type: 'image/jpeg' }) : file
}

export async function uploadPhoto(file) {
  const form = new FormData()
  form.append('file', await shrink(file))
  return (await call('/uploads', { form })).url
}

export async function pdfFile(path, name) {
  const response = await fetch(`${API_URL}${path}`, {
    headers: authorization(),
  })
  if (!response.ok) {
    const data = await response.json().catch(() => null)
    throw new Error(data?.message || `PDF failed (${response.status})`)
  }
  return new File([await response.blob()], `${name}.pdf`, {
    type: 'application/pdf',
  })
}

export function download(file) {
  const url = URL.createObjectURL(file)
  const link = Object.assign(document.createElement('a'), {
    href: url,
    download: file.name,
  })
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

export const rupees = (paise) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
  }).format((paise ?? 0) / 100)

export const toPaise = (value) => Math.round(Number(value) * 100)

export const day = (value) =>
  value
    ? new Date(value).toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      })
    : ''

export const dayTime = (value) =>
  value
    ? new Date(value).toLocaleString('en-IN', {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      })
    : ''

/** A WhatsApp chat link for an Indian number. */
export const whatsappLink = (phone, text = '') =>
  `https://wa.me/91${String(phone).replace(/\D/g, '').slice(-10)}${
    text ? `?text=${encodeURIComponent(text)}` : ''
  }`
