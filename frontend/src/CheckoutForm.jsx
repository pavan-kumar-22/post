import { useEffect, useState } from 'react'
import { api } from './api.js'
import { openCashfreeCheckout } from './cashfree.js'

export default function CheckoutForm() {
  const [product, setProduct] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    api('/payments/product')
      .then(setProduct)
      .catch((err) => setError(err.message))
  }, [])

  async function pay(event) {
    event.preventDefault()
    const customer = Object.fromEntries(new FormData(event.currentTarget))
    setError('')
    setBusy(true)
    try {
      await openCashfreeCheckout(customer)
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }

  return (
    <form className="card" onSubmit={pay}>
      <h1>Checkout</h1>
      {product && (
        <p className="price">
          <span>{product.name}</span>
          <strong>
            {product.currency} {product.amount}
          </strong>
        </p>
      )}
      <label>
        Name
        <input name="name" autoComplete="name" required minLength={2} />
      </label>
      <label>
        Email
        <input name="email" type="email" autoComplete="email" required />
      </label>
      <label>
        Mobile number
        <input
          name="phone"
          type="tel"
          autoComplete="tel-national"
          pattern="[6-9][0-9]{9}"
          title="10-digit Indian mobile number"
          required
        />
      </label>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <button type="submit" disabled={!product || busy}>
        {busy ? 'Opening Cashfree…' : 'Pay now'}
      </button>
    </form>
  )
}
