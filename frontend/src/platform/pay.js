import { load } from '@cashfreepayments/cashfree-js'

/** Moves the browser to Cashfree to pay an opened payment. */
export async function openCheckout({ mode, paymentSessionId }) {
  const cashfree = await load({ mode })
  if (!cashfree) throw new Error('Could not load Cashfree checkout')
  const result = await cashfree.checkout({
    paymentSessionId,
    redirectTarget: '_self',
  })
  if (result?.error) throw new Error(result.error.message)
}
