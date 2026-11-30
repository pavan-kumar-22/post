import { useEffect, useState } from 'react'
import { api } from './api.js'

const MAX_BYTES = 5 * 1024 * 1024
const MODE_NOTES = {
  test: 'TEST MODE: images are saved on this computer, not in S3.',
  live: 'LIVE MODE: images are uploaded to your S3 bucket.',
}

export default function Upload() {
  const [mode, setMode] = useState('')
  const [file, setFile] = useState(null)
  const [localUrl, setLocalUrl] = useState('')
  const [uploaded, setUploaded] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    api('/uploads/mode')
      .then((data) => setMode(data.mode))
      .catch((err) => setError(err.message))
  }, [])

  // Free the browser memory held by the previous preview.
  useEffect(() => () => URL.revokeObjectURL(localUrl), [localUrl])

  function choose(event) {
    const chosen = event.target.files[0]
    const tooBig = chosen?.size > MAX_BYTES
    setError(tooBig ? 'The image must be 5 MB or smaller' : '')
    setUploaded(null)
    setFile(chosen && !tooBig ? chosen : null)
    setLocalUrl(chosen && !tooBig ? URL.createObjectURL(chosen) : '')
  }

  async function upload(event) {
    event.preventDefault()
    setError('')
    setBusy(true)
    try {
      const body = new FormData()
      body.append('file', file)
      // No content-type header: the browser sets it for file uploads.
      setUploaded(
        await api('/uploads', { method: 'POST', body, headers: {} }),
      )
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="card" onSubmit={upload}>
      <h1>Image upload</h1>
      {mode && <p role="status">{MODE_NOTES[mode]}</p>}
      <label>
        Image (JPG, PNG, GIF or WEBP, up to 5 MB)
        <input
          type="file"
          accept="image/jpeg,image/png,image/gif,image/webp"
          onChange={choose}
        />
      </label>
      {localUrl && !uploaded && (
        <figure>
          <img src={localUrl} alt="Selected file" />
          <figcaption>Preview before upload</figcaption>
        </figure>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <button type="submit" disabled={!file || busy}>
        {busy ? 'Uploading…' : 'Upload'}
      </button>
      {uploaded && (
        <figure>
          <img src={uploaded.url} alt="Uploaded file" />
          <figcaption className="order-id">
            Uploaded as {uploaded.key}
          </figcaption>
          {uploaded.mode === 'live' && (
            <a href={uploaded.url} target="_blank" rel="noreferrer">
              Open image (link works for 1 hour)
            </a>
          )}
        </figure>
      )}
    </form>
  )
}
