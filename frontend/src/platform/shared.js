import { useCallback, useEffect, useState } from 'react'
import { API_URL } from '../../../shared/config.js'
import { api } from '../api.js'

const TOKEN = 'sessionToken'

export const getToken = () => localStorage.getItem(TOKEN)
export const setToken = (token) =>
  token ? localStorage.setItem(TOKEN, token) : localStorage.removeItem(TOKEN)

/** Calls the API as the signed-in user. Pass `body` to send a POST. */
export function call(path, body, method = body ? 'POST' : 'GET') {
  const token = getToken()
  return api(path, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(token && { authorization: `Bearer ${token}` }),
    },
    body: body && JSON.stringify(body),
  })
}

export async function openPdf(path) {
  const token = getToken()
  const res = await fetch(`${API_URL}${path}`, {
    headers: token ? { authorization: `Bearer ${token}` } : {},
  })
  if (!res.ok) {
    const data = await res.json().catch(() => null)
    throw new Error(data?.message || `PDF failed (${res.status})`)
  }
  const blob = await res.blob()
  const url = URL.createObjectURL(blob)
  window.open(url, '_blank', 'noopener,noreferrer')
}

/** Loads `path`; `reload` fetches it again. */
export function useData(path) {
  const [state, setState] = useState({})
  const [version, setVersion] = useState(0)

  useEffect(() => {
    let cancelled = false
    call(path)
      .then((data) => !cancelled && setState({ data }))
      .catch((err) => !cancelled && setState({ error: err.message }))
    return () => {
      cancelled = true
    }
  }, [path, version])

  const reload = useCallback(() => setVersion((n) => n + 1), [])
  return { ...state, reload }
}

export const rupees = (paise) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
  }).format((paise ?? 0) / 100)

export const toPaise = (value) => Math.round(Number(value) * 100)

export const CATEGORIES = {
  CARPENTRY: 'Carpentry (వడ్రంగి)',
  FENCING: 'Fencing (ఫెన్సింగ్)',
  ROOFING: 'Roofing sheets (రేకులు)',
  ALUMINIUM: 'Aluminium',
  DOORS_WINDOWS: 'Doors and windows',
  FURNITURE: 'Furniture',
  OTHER: 'Other',
}

export const UNITS = {
  SQFT: 'per sq ft',
  RFT: 'per running ft',
  PIECE: 'per piece',
  FIXED: 'fixed price',
}

export const STATUS = {
  NEW: 'Request received',
  LEAD_SENT: 'Sent to dealers',
  ASSIGNED: 'Visit planned',
  MEASURED: 'Site measured',
  QUOTE_DRAFT: 'Preparing quote',
  QUOTED: 'Quote ready',
  APPROVED: 'Approved, advance due',
  ADVANCE_PAID: 'Advance paid',
  IN_PROGRESS: 'Work in progress',
  WORK_DONE: 'Work done, checking',
  COMPLETED: 'Completed, final payment due',
  CLOSED: 'Closed',
}
