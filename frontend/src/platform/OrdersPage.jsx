import { useEffect } from 'react'
import { openCheckout } from './pay.js'
import { rupees, useData } from './shared.js'
import { Action, Problem, SignedIn } from './ui.jsx'
import { ORDER_STATUS } from './orderStatus.js'

function Order({ id }) {
  const { data: order, error, reload } = useData(`/orders/${id}`)
  const stillMoving =
    order?.status === 'PENDING_PAYMENT' ||
    order?.shops?.some((shop) =>
      ['NEW', 'ACCEPTED', 'PACKED', 'BOOKING', 'OUT_FOR_DELIVERY'].includes(
        shop.status,
      ),
    )

  useEffect(() => {
    if (!stillMoving) return undefined
    const timer = window.setInterval(reload, 15000)
    return () => window.clearInterval(timer)
  }, [reload, stillMoving])

  if (!order) return <Problem text={error} />

  return (
    <>
      <div className="order-payment-state" role="status">
        <span
          className={`order-state-dot ${order.status === 'PAID' ? 'is-paid' : ''}`}
        />
        <span>
          <strong>
            {order.status === 'PAID'
              ? 'Payment received'
              : (ORDER_STATUS[order.status] ?? order.status)}
          </strong>
          <small>
            {stillMoving
              ? 'Order updates refresh automatically'
              : 'Order status is up to date'}
          </small>
        </span>
      </div>
      {order.shops.map((shop) => (
        <fieldset className="stop order-shop-card" key={shop.id}>
          <legend>{shop.shopName}</legend>
          <p>
            {ORDER_STATUS[shop.status] ?? shop.status} · {shop.deliveryMethod}
          </p>
          {shop.deliveryMethod === 'PICKUP' && shop.pickupLocation && (
            <div className="pickup-location">
              <strong>Pickup location</strong>
              <span>
                {shop.pickupLocation.street}, {shop.pickupLocation.city},{' '}
                {shop.pickupLocation.state} {shop.pickupLocation.pincode}
              </span>
              <a href={`tel:${shop.pickupLocation.phone}`}>
                {shop.pickupLocation.phone}
              </a>
            </div>
          )}
          {shop.deliveryMethod === 'PICKUP' && (
            <PickupProgress status={shop.status} />
          )}
          {shop.items.map((item, index) => (
            <p className="price" key={index}>
              <span>
                {item.name} × {item.qty}
              </span>
              <span>{rupees(item.unitPricePaise * item.qty)}</span>
            </p>
          ))}
          <p className="price">
            <span>Delivery</span>
            <span>{rupees(shop.deliveryPaise)}</span>
          </p>
          {shop.deliveryRef && (
            <p className="order-id">Delivery reference {shop.deliveryRef}</p>
          )}
          {shop.trackingUrl && (
            <a href={shop.trackingUrl} target="_blank" rel="noreferrer">
              Track delivery
            </a>
          )}
        </fieldset>
      ))}
      <p className="price">
        <strong>Total</strong>
        <strong>{rupees(order.totalPaise)}</strong>
      </p>
      {order.refundDuePaise > 0 && (
        <p>Refund due to you: {rupees(order.refundDuePaise)}</p>
      )}
      {order.status === 'PENDING_PAYMENT' && order.paymentSessionId && (
        <Action
          run={() =>
            openCheckout({
              mode: order.paymentMode,
              paymentSessionId: order.paymentSessionId,
            })
          }
        >
          Pay now
        </Action>
      )}
      <button type="button" onClick={reload}>
        Refresh order
      </button>
    </>
  )
}

function PickupProgress({ status }) {
  if (status === 'AWAITING_PAYMENT') {
    return (
      <p className="pickup-note">
        Pickup preparation starts after payment is confirmed.
      </p>
    )
  }
  if (status === 'REJECTED') {
    return (
      <p className="pickup-note is-error">
        The shop could not fulfill this order. Check the refund due above or
        contact support.
      </p>
    )
  }
  const steps = [
    ['NEW', 'Shop received order'],
    ['ACCEPTED', 'Shop accepted'],
    ['PACKED', 'Ready for pickup'],
    ['DELIVERED', 'Collected'],
  ]
  const current = steps.findIndex(([key]) => key === status)
  return (
    <ol className="pickup-progress" aria-label="Pickup progress">
      {steps.map(([key, label], index) => (
        <li className={index <= current ? 'is-complete' : ''} key={key}>
          <span aria-hidden="true">{index < current ? '✓' : index + 1}</span>
          <small>{label}</small>
        </li>
      ))}
    </ol>
  )
}

function List() {
  const { data: orders, error } = useData('/orders')
  return (
    <>
      <Problem text={error} />
      {orders?.length === 0 && <p>No orders yet.</p>}
      {orders?.map((order) => (
        <a className="price" href={`/orders/${order.id}`} key={order.id}>
          <span>
            {new Date(order.createdAt).toLocaleString('en-IN')}
            <br />
            {ORDER_STATUS[order.status] ?? order.status}
          </span>
          <strong>{rupees(order.totalPaise)}</strong>
        </a>
      ))}
    </>
  )
}

export default function OrdersPage({ id }) {
  return (
    <div className="card wide">
      <h1>My orders</h1>
      <SignedIn>{id ? <Order id={id} /> : <List />}</SignedIn>
    </div>
  )
}
