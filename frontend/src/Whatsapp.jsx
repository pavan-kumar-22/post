import { useCallback, useEffect, useState } from 'react'
import { api } from './api.js'

const MODE_NOTES = {
  test: 'TEST MODE: nothing is sent to WhatsApp. Replies are samples.',
  live: 'LIVE MODE: messages go to real WhatsApp numbers.',
}

export default function Whatsapp() {
  const [mode, setMode] = useState('')
  const [key, setKey] = useState('')
  const [type, setType] = useState('text')
  const [messages, setMessages] = useState([])
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)

  const headers = useCallback(
    () => ({ 'content-type': 'application/json', 'x-admin-key': key }),
    [key],
  )

  const refresh = useCallback(
    () =>
      api('/whatsapp/messages', { headers: headers() })
        .then(setMessages)
        .catch((err) => setError(err.message)),
    [headers],
  )

  useEffect(() => {
    api('/whatsapp/mode')
      .then((data) => setMode(data.mode))
      .catch((err) => setError(err.message))
  }, [])

  // Test mode needs no key, so show the history straight away.
  useEffect(() => {
    if (mode === 'test') refresh()
  }, [mode, refresh])

  async function send(event) {
    event.preventDefault()
    const values = Object.fromEntries(new FormData(event.currentTarget))
    if (values.parameters !== undefined) {
      // One template value per line, in the order of {{1}}, {{2}}…
      values.parameters = values.parameters
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
    }
    if (!values.caption) delete values.caption
    setError('')
    setStatus('')
    setBusy(true)
    try {
      const result = await api('/whatsapp/send', {
        method: 'POST',
        headers: headers(),
        body: JSON.stringify({ ...values, type }),
      })
      setStatus(`Message ${result.status}`)
      await refresh()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="card">
      <h1>WhatsApp</h1>
      {mode && <p role="status">{MODE_NOTES[mode]}</p>}
      {mode === 'live' && (
        <label>
          Access key
          <input
            type="password"
            value={key}
            onChange={(event) => setKey(event.target.value)}
          />
        </label>
      )}
      <form className="card" onSubmit={send}>
        <label>
          Phone number with country code
          <input
            name="to"
            type="tel"
            placeholder="+919999999999"
            pattern="\+[1-9][0-9]{7,14}"
            required
          />
        </label>
        <label>
          Message type
          <select
            value={type}
            onChange={(event) => setType(event.target.value)}
          >
            <option value="text">Text</option>
            <option value="template">Template</option>
            <option value="image">Image</option>
          </select>
        </label>
        {type === 'text' && (
          <label>
            Message
            <textarea name="body" rows={3} maxLength={4096} required />
          </label>
        )}
        {type === 'template' && (
          <>
            <label>
              Template name
              <input name="template" defaultValue="hello_world" required />
            </label>
            <label>
              Language
              <input name="language" defaultValue="en_US" required />
            </label>
            <label>
              Template values, one per line (optional)
              <textarea name="parameters" rows={3} />
            </label>
          </>
        )}
        {type === 'image' && (
          <>
            <label>
              Image address (https)
              <input name="link" type="url" pattern="https://.*" required />
            </label>
            <label>
              Caption (optional)
              <input name="caption" maxLength={1024} />
            </label>
          </>
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {status && <p role="status">{status}</p>}
        <button type="submit" disabled={busy}>
          {busy ? 'Sending…' : 'Send message'}
        </button>
        <button
          type="button"
          onClick={() => {
            setError('')
            refresh()
          }}
        >
          Refresh messages
        </button>
      </form>
      {messages.map((message) => (
        <p className="price" key={message.id}>
          <span>
            <strong>
              {message.direction === 'sent' ? 'To' : 'From'} {message.contact}
            </strong>
            <br />
            {message.text}
          </span>
          <span>{message.status}</span>
        </p>
      ))}
    </div>
  )
}
