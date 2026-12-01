import { call, openPdf, rupees, toPaise, useData } from './shared.js'
import { Action, Field, Form, Problem } from './ui.jsx'

export default function AdminOrdersPos() {
  const orders = useData('/admin/orders')
  const pos = useData('/admin/pos-bills')
  const returns = useData('/admin/returns')

  const refreshAll = () => {
    orders.reload()
    pos.reload()
    returns.reload()
  }

  return (
    <div className="admin-section">
      <h2>Return Requests</h2>
      <Problem text={returns.error} />
      {returns.data?.length === 0 && <p>No return requests.</p>}
      {returns.data?.map((ret) => (
        <div className="stop" key={ret.id}>
          <p>
            <strong>{ret.shopName}</strong> · {ret.status} · Refund{' '}
            {rupees(ret.refundPaise)}
            <br />
            Reason: {ret.reason}
          </p>
          {ret.status === 'REQUESTED' && (
            <div className="row-inline">
              <Action
                run={async () => {
                  await call(`/admin/returns/${ret.id}/resolve`, {
                    approve: true,
                  })
                  refreshAll()
                }}
              >
                Approve &amp; Reverse Commission
              </Action>
              <Action
                run={async () => {
                  await call(`/admin/returns/${ret.id}/resolve`, {
                    approve: false,
                  })
                  refreshAll()
                }}
              >
                Reject Return
              </Action>
            </div>
          )}
        </div>
      ))}

      <h2>All Online Orders</h2>
      <Problem text={orders.error} />
      {orders.data?.map((order) => (
        <div className="stop" key={order.id}>
          <p className="price">
            <span>
              <strong>{order.customerName}</strong> ({order.city}) ·{' '}
              {order.status}
              <br />
              Total {rupees(order.totalPaise)} (GST {rupees(order.taxPaise)})
              {order.refundDuePaise > 0 &&
                ` · Refund due ${rupees(order.refundDuePaise)}`}
            </span>
            <button
              type="button"
              onClick={() => openPdf(`/pdf/orders/${order.id}`)}
            >
              Invoice PDF
            </button>
          </p>
          {order.shops.map((so) => (
            <div key={so.id}>
              <small>
                • {so.shopName}: {so.status} ({so.deliveryMethod}) ·{' '}
                {rupees(so.subtotalPaise)}
                {so.commissionPaise !== null &&
                  ` · Comm ${rupees(so.commissionPaise)}`}
                {so.overdue && (
                  <strong className="error"> · NOT ACCEPTED IN TIME</strong>
                )}
              </small>
              {so.overdue && (
                <Action
                  run={async () => {
                    await call(
                      `/admin/shop-orders/${so.id}/cancel`,
                      undefined,
                      'POST',
                    )
                    refreshAll()
                  }}
                >
                  Cancel this order and mark refund due
                </Action>
              )}
            </div>
          ))}
          {order.refundDuePaise > 0 && (
            <Form
              button="Record refund sent"
              run={async (v) => {
                await call(`/admin/orders/${order.id}/refund`, {
                  amountPaise: toPaise(v.amount),
                  reference: v.reference,
                })
                refreshAll()
              }}
            >
              <Field
                label="Amount refunded (Rs)"
                name="amount"
                type="number"
                min="0.01"
                step="0.01"
                defaultValue={order.refundDuePaise / 100}
              />
              <Field label="Bank or gateway reference" name="reference" />
            </Form>
          )}
        </div>
      ))}

      <h2>Shop Counter (POS) Bills</h2>
      <Problem text={pos.error} />
      {pos.data?.length === 0 && <p>No counter POS bills synced yet.</p>}
      {pos.data?.map((bill) => (
        <div className="stop" key={bill.id}>
          <p className="price">
            <span>
              <strong>
                {bill.shopName} · #{bill.billNo}
              </strong>{' '}
              ({bill.paymentMode})
              {bill.hasStockConflict && (
                <strong className="error"> · STOCK CONFLICT</strong>
              )}
              <br />
              {bill.customerName} · {rupees(bill.totalPaise)} ·{' '}
              {new Date(bill.billedAt).toLocaleString()}
            </span>
            <button
              type="button"
              onClick={() => openPdf(`/pdf/pos/${bill.id}`)}
            >
              POS PDF
            </button>
          </p>
          {bill.hasStockConflict && (
            <small className="error">
              Conflict items:{' '}
              {bill.conflictItems
                .map((c) => `${c.name} (short ${c.shortQty})`)
                .join(', ')}
            </small>
          )}
        </div>
      ))}

      <button type="button" onClick={refreshAll}>
        Refresh Orders &amp; POS
      </button>
    </div>
  )
}
