import { useEffect, useState } from 'react'
import { api } from './api.js'

const MESSAGES = {
  PAID: 'Payment successful',
  ACTIVE: 'Payment not completed yet',
  EXPIRED: 'Order expired',
  TERMINATED: 'Order cancelled',
  FAILED: 'Order could not be created',
}

export default function PaymentStatus({ orderId }) {
  const [order, setOrder] = useState(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    api(`/payments/orders/${encodeURIComponent(orderId)}`)
      .then((data) => {
        setOrder(data)
        setError('')
      })
      .catch((err) => setError(err.message))
  }, [orderId, attempt])

  return (
    <div className="card">
      <h1>
        {order ? (MESSAGES[order.status] ?? order.status) : 'Payment status'}
      </h1>
      {!order && !error && <p>Checking your payment…</p>}
      {order && (
        <p className="price">
          <span>Amount</span>
          <strong>
            {order.currency} {order.amount}
          </strong>
        </p>
      )}
      <p className="order-id">Order {orderId}</p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {order?.status !== 'PAID' && (
        <button type="button" onClick={() => setAttempt((n) => n + 1)}>
          Check again
        </button>
      )}
      <a href="/">Back to checkout</a>
    </div>
  )
}
