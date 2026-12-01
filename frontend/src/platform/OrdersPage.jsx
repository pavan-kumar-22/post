import { openCheckout } from './pay.js'
import { rupees, useData } from './shared.js'
import { Action, Problem, SignedIn } from './ui.jsx'
import { ORDER_STATUS } from './orderStatus.js'

function Order({ id }) {
  const { data: order, error, reload } = useData(`/orders/${id}`)
  if (!order) return <Problem text={error} />

  return (
    <>
      <h2>{ORDER_STATUS[order.status] ?? order.status}</h2>
      {order.shops.map((shop) => (
        <fieldset className="stop" key={shop.id}>
          <legend>{shop.shopName}</legend>
          <p>
            {ORDER_STATUS[shop.status] ?? shop.status} ·{' '}
            {shop.deliveryMethod}
          </p>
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
        Refresh
      </button>
    </>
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
