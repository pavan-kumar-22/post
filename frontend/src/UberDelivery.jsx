import { useEffect, useState } from 'react'
import { api } from './api.js'

const MODE_NOTES = {
  test: 'TEST MODE: sample data. Nothing is sent to Uber. The status moves every 15 seconds.',
  sandbox: 'SANDBOX MODE: Uber test environment with a simulated courier.',
  live: 'LIVE MODE: this books real couriers and costs money.',
}

const FIELDS = [
  ['name', 'Name'],
  ['phone', 'Phone with country code'],
  ['street', 'Street address'],
  ['city', 'City'],
  ['state', 'State'],
  ['zipCode', 'Postal code'],
  ['country', 'Country code'],
]

const sample = (name, street, zipCode) => ({
  name,
  phone: '+919999999999',
  street,
  city: 'Bengaluru',
  state: 'Karnataka',
  zipCode,
  country: 'IN',
})

function Stop({ title, value, onChange }) {
  return (
    <fieldset className="stop">
      <legend>{title}</legend>
      {FIELDS.map(([key, label]) => (
        <label key={key}>
          {label}
          <input
            required
            value={value[key]}
            onChange={(event) =>
              onChange({ ...value, [key]: event.target.value })
            }
          />
        </label>
      ))}
    </fieldset>
  )
}

export default function UberDelivery() {
  const [mode, setMode] = useState('')
  const [pickup, setPickup] = useState(() =>
    sample('Sample shop', '1 MG Road', '560001'),
  )
  const [dropoff, setDropoff] = useState(() =>
    sample('Sample customer', '100 Feet Road, Indiranagar', '560038'),
  )
  const [item, setItem] = useState({ name: 'Parcel', quantity: 1 })
  const [quote, setQuote] = useState(null)
  const [delivery, setDelivery] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    api('/delivery/mode')
      .then((data) => setMode(data.mode))
      .catch((err) => setError(err.message))
  }, [])

  async function attempt(action) {
    setError('')
    setBusy(true)
    try {
      await action()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const post = (path, body) =>
    api(path, { method: 'POST', body: JSON.stringify(body) })

  // A price belongs to its addresses, so changing them clears it.
  const editStop = (set) => (value) => {
    set(value)
    setQuote(null)
  }

  function getQuote(event) {
    event.preventDefault()
    setDelivery(null)
    attempt(async () => {
      setQuote(await post('/delivery/quote', { pickup, dropoff }))
    })
  }

  const request = () =>
    attempt(async () => {
      const { quoteId } = quote
      setDelivery(
        await post('/delivery/orders', { quoteId, pickup, dropoff, item }),
      )
      setQuote(null)
    })

  const refresh = () =>
    attempt(async () => {
      setDelivery(await api(`/delivery/orders/${delivery.id}`))
    })

  const cancel = () =>
    attempt(async () => {
      setDelivery(await post(`/delivery/orders/${delivery.id}/cancel`, {}))
    })

  return (
    <form className="card" onSubmit={getQuote}>
      <h1>Uber Direct</h1>
      {mode && <p role="status">{MODE_NOTES[mode]}</p>}
      <Stop title="Pickup" value={pickup} onChange={editStop(setPickup)} />
      <Stop title="Drop-off" value={dropoff} onChange={editStop(setDropoff)} />
      <label>
        Item
        <input
          required
          value={item.name}
          onChange={(event) => setItem({ ...item, name: event.target.value })}
        />
      </label>
      <label>
        Quantity
        <input
          type="number"
          min="1"
          max="100"
          required
          value={item.quantity}
          onChange={(event) =>
            setItem({ ...item, quantity: event.target.value })
          }
        />
      </label>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <button type="submit" disabled={busy}>
        Get price
      </button>
      {quote && (
        <>
          <p className="price">
            <span>
              Delivery price
              {quote.minutes && `, about ${quote.minutes} min`}
            </span>
            <strong>
              {quote.currency} {quote.amount}
            </strong>
          </p>
          <button type="button" onClick={request} disabled={busy}>
            Request delivery
          </button>
        </>
      )}
      {delivery && (
        <>
          <p className="price" role="status">
            <span>Status</span>
            <strong>{delivery.status}</strong>
          </p>
          <p className="order-id">Delivery {delivery.id}</p>
          {delivery.trackingUrl && (
            <a href={delivery.trackingUrl} target="_blank" rel="noreferrer">
              Open tracking page
            </a>
          )}
          <button type="button" onClick={refresh} disabled={busy}>
            Refresh status
          </button>
          {!['delivered', 'canceled'].includes(delivery.status) && (
            <button type="button" onClick={cancel} disabled={busy}>
              Cancel delivery
            </button>
          )}
        </>
      )}
    </form>
  )
}
