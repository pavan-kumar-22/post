import { load } from '@cashfreepayments/cashfree-js'
import { api } from './api.js'

/** Creates an order for `customer` and moves the browser to Cashfree. */
export async function openCashfreeCheckout(customer) {
  const order = await api('/payments/orders', {
    method: 'POST',
    body: JSON.stringify(customer),
  })
  const cashfree = await load({ mode: order.mode })
  if (!cashfree) throw new Error('Could not load Cashfree checkout')
  const result = await cashfree.checkout({
    paymentSessionId: order.paymentSessionId,
    redirectTarget: '_self',
  })
  if (result?.error) throw new Error(result.error.message)
}
