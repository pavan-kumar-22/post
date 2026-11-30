import { useEffect, useState } from 'react'
import { api } from './api.js'
import { enableNotifications, listenForMessages } from './firebase.js'

const TYPES = ['general', 'order', 'payment', 'offer']

export default function Notifications() {
  const [token, setToken] = useState('')
  const [received, setReceived] = useState([])
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let unsubscribe
    let cancelled = false
    listenForMessages((data) => {
      setReceived((list) => [{ ...data, id: crypto.randomUUID() }, ...list])
    })
      .then((stop) => {
        if (cancelled) stop()
        else unsubscribe = stop
      })
      .catch((err) => setError(err.message))
    return () => {
      cancelled = true
      unsubscribe?.()
    }
  }, [])

  async function enable() {
    setError('')
    try {
      setToken(await enableNotifications())
    } catch (err) {
      setError(err.message)
    }
  }

  async function send(event) {
    event.preventDefault()
    const message = Object.fromEntries(new FormData(event.currentTarget))
    setError('')
    setStatus('')
    setBusy(true)
    try {
      await api('/notifications/send', {
        method: 'POST',
        body: JSON.stringify(message),
      })
      setStatus('Notification sent')
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="card" onSubmit={send}>
      <h1>Push notification</h1>
      <button type="button" onClick={enable}>
        Enable on this device
      </button>
      <label>
        Device token
        <textarea
          name="token"
          rows={3}
          required
          value={token}
          onChange={(event) => setToken(event.target.value)}
        />
      </label>
      <label>
        Type
        <select name="type">
          {TYPES.map((type) => (
            <option key={type}>{type}</option>
          ))}
        </select>
      </label>
      <label>
        Title
        <input name="title" required maxLength={100} />
      </label>
      <label>
        Message
        <textarea name="body" rows={3} required maxLength={500} />
      </label>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {status && <p role="status">{status}</p>}
      <button type="submit" disabled={busy}>
        {busy ? 'Sending…' : 'Send notification'}
      </button>
      {received.length > 0 && (
        <section>
          <h2>Received</h2>
          {received.map((item) => (
            <p className="price" key={item.id}>
              <span>
                <strong>{item.title}</strong>
                <br />
                {item.body}
              </span>
              <span>{item.type}</span>
            </p>
          ))}
        </section>
      )}
    </form>
  )
}
