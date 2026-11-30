import { useEffect, useState } from 'react'
import { api } from './api.js'
import { openCashfreeCheckout } from './cashfree.js'
import { enableNotifications, listenForMessages } from './firebase.js'

const SAMPLE_CUSTOMER = {
  name: 'Test Customer',
  email: 'test@example.com',
  phone: '9999999999',
}

export default function QuickTest() {
  const [payment, setPayment] = useState({})
  const [push, setPush] = useState({})

  useEffect(() => {
    let unsubscribe
    let cancelled = false
    listenForMessages((data) => {
      setPush({ message: `Received: ${data.title} - ${data.body}` })
    })
      .then((stop) => {
        if (cancelled) stop()
        else unsubscribe = stop
      })
      .catch((err) => setPush({ error: err.message }))
    return () => {
      cancelled = true
      unsubscribe?.()
    }
  }, [])

  async function testPayment() {
    setPayment({ busy: true, message: 'Opening Cashfree…' })
    try {
      await openCashfreeCheckout(SAMPLE_CUSTOMER)
    } catch (err) {
      setPayment({ error: err.message })
    }
  }

  async function testNotification() {
    setPush({ busy: true, message: 'Sending…' })
    try {
      const token = await enableNotifications()
      await api('/notifications/send', {
        method: 'POST',
        body: JSON.stringify({
          token,
          type: 'general',
          title: 'Test notification',
          body: 'Push notifications are working',
        }),
      })
      // The message can arrive before this line runs, so don't overwrite it.
      setPush((current) =>
        current.busy
          ? { message: 'Sent. Waiting for it to arrive…' }
          : current,
      )
    } catch (err) {
      setPush({ error: err.message })
    }
  }

  return (
    <div className="card">
      <h1>Quick test</h1>

      <button type="button" onClick={testPayment} disabled={payment.busy}>
        Test Cashfree payment
      </button>
      <Result {...payment} />

      <button type="button" onClick={testNotification} disabled={push.busy}>
        Test push notification
      </button>
      <Result {...push} />
    </div>
  )
}

function Result({ message, error }) {
  if (error) {
    return (
      <p className="error" role="alert">
        {error}
      </p>
    )
  }
  return message ? <p role="status">{message}</p> : null
}
