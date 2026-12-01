import { useEffect, useState } from 'react'
import { api } from './api.js'

/**
 * Shared frame for the SMS and email pages: shows the mode, asks for the
 * access key in live mode and gives its children a `post` function.
 */
export default function MessagingPage({ title, service, notes, children }) {
  const [mode, setMode] = useState('')
  const [key, setKey] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    api(`/${service}/mode`)
      .then((data) => setMode(data.mode))
      .catch((err) => setError(err.message))
  }, [service])

  const post = (path, body) =>
    api(path, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-admin-key': key },
      body: JSON.stringify(body),
    })

  return (
    <div className="card">
      <h1>{title}</h1>
      {mode && <p role="status">{notes[mode]}</p>}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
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
      {children(post)}
    </div>
  )
}

/** A form that runs `run` with its values and shows the result or error. */
export function SendForm({ title, button, run, children }) {
  const [state, setState] = useState({})

  async function submit(event) {
    event.preventDefault()
    const values = Object.fromEntries(new FormData(event.currentTarget))
    setState({ busy: true })
    try {
      setState({ message: await run(values) })
    } catch (err) {
      setState({ error: err.message })
    }
  }

  return (
    <form className="card" onSubmit={submit}>
      <h2>{title}</h2>
      {children}
      {state.error && (
        <p className="error" role="alert">
          {state.error}
        </p>
      )}
      {state.message && (
        <p role="status" className="order-id">
          {state.message}
        </p>
      )}
      <button type="submit" disabled={state.busy}>
        {state.busy ? 'Please wait…' : button}
      </button>
    </form>
  )
}
