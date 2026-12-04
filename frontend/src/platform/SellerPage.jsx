import { ORDER_STATUS } from './orderStatus.js'
import { call, rupees, toPaise, useData } from './shared.js'
import { Action, Field, Form, Problem, SignedIn } from './ui.jsx'

/** The buttons a shop sees for an order in each state. */
function steps(order) {
  const pickup = order.deliveryMethod === 'PICKUP'
  return {
    NEW: [
      ['accept', 'Accept order'],
      ['reject', 'Reject order'],
    ],
    ACCEPTED: [['pack', 'Mark as packed']],
    PACKED: pickup
      ? [['deliver', 'Customer collected it']]
      : [['dispatch', 'Send for delivery']],
    OUT_FOR_DELIVERY: [['deliver', 'Mark as delivered']],
  }[order.status]
}

function Orders({ onChange }) {
  const { data: orders, error, reload } = useData('/shop/orders')
  return (
    <>
      <h2>Orders</h2>
      <Problem text={error} />
      {orders?.length === 0 && <p>No orders yet.</p>}
      {orders?.map((order) => (
        <fieldset className="stop" key={order.id}>
          <legend>
            {ORDER_STATUS[order.status] ?? order.status} ·{' '}
            {order.deliveryMethod}
          </legend>
          <p>
            {order.items.map((i) => `${i.name} × ${i.qty}`).join(', ')}
            <br />
            {rupees(order.subtotalPaise + order.taxPaise)} + delivery{' '}
            {rupees(order.deliveryPaise)}
          </p>
          <p>
            {order.address.name} · {order.address.phone}
            <br />
            {order.address.street}, {order.address.city} {order.address.pincode}
          </p>
          {order.deliveryRef && (
            <p className="order-id">Delivery {order.deliveryRef}</p>
          )}
          {steps(order)?.map(([action, label]) => (
            <Action
              key={action}
              run={async () => {
                await call(`/shop/orders/${order.id}`, { action })
                reload()
                onChange()
              }}
            >
              {label}
            </Action>
          ))}
        </fieldset>
      ))}
      <button type="button" onClick={reload}>
        Check for new orders
      </button>
    </>
  )
}

function Products() {
  const { data: products, error, reload } = useData('/shop/products')
  const { data: categories } = useData('/categories')

  return (
    <>
      <h2>Products and stock</h2>
      <Problem text={error} />
      {products?.map((product) => (
        <details key={product.id}>
          <summary>
            {product.name}: {rupees(product.pricePaise)} · {product.available}{' '}
            available
            {product.lowStock && ' · LOW STOCK'}
            {!product.active && ' · hidden'}
          </summary>
          <p>
            In shop {product.onHand}, held for payment {product.reserved}
          </p>
          <Form
            button="Change stock"
            run={async (v) => {
              await call(`/shop/products/${product.id}/stock`, {
                qty: Number(v.qty),
                reason: v.reason,
              })
              reload()
            }}
          >
            <Field
              label="Add (use minus to remove)"
              name="qty"
              type="number"
              step="1"
            />
            <Field label="Reason" name="reason" />
          </Form>
          <Form
            button="Change price"
            run={async (v) => {
              await call(
                `/shop/products/${product.id}`,
                { pricePaise: toPaise(v.price) },
                'PATCH',
              )
              reload()
            }}
          >
            <Field
              label="Price (Rs)"
              name="price"
              type="number"
              min="1"
              step="any"
              defaultValue={product.pricePaise / 100}
            />
          </Form>
          <Action
            run={async () => {
              await call(
                `/shop/products/${product.id}`,
                { active: !product.active },
                'PATCH',
              )
              reload()
            }}
          >
            {product.active ? 'Hide from shop' : 'Show in shop'}
          </Action>
        </details>
      ))}

      <Form
        button="Add product"
        run={async (v) => {
          await call('/shop/products', {
            categoryId: v.categoryId,
            name: v.name,
            description: v.description,
            pricePaise: toPaise(v.price),
            weightGrams: Number(v.weight),
            openingStock: Number(v.stock),
            ...(v.imageUrl && { imageUrl: v.imageUrl }),
          })
          reload()
        }}
      >
        <h2>New product</h2>
        {categories?.length === 0 && (
          <p>Ask the admin to add a category first.</p>
        )}
        <label>
          Category
          <select name="categoryId" required>
            {categories?.map((category) => (
              <option value={category.id} key={category.id}>
                {category.name}
              </option>
            ))}
          </select>
        </label>
        <Field label="Name" name="name" />
        <Field label="Description" name="description" required={false} />
        <Field
          label="Price (Rs)"
          name="price"
          type="number"
          min="1"
          step="any"
        />
        <Field label="Weight in grams" name="weight" type="number" min="1" />
        <Field label="Stock now" name="stock" type="number" min="0" />
        <Field
          label="Image address (https, optional)"
          name="imageUrl"
          type="url"
          required={false}
        />
      </Form>
    </>
  )
}

function Shop() {
  const { data: summary, error, reload } = useData('/shop/summary')
  const rows = summary && [
    ['New orders', summary.newOrders],
    ['Delivered sales', rupees(summary.deliveredSalesPaise)],
    ['Platform commission', rupees(summary.commissionPaise)],
    ['To be paid to you', rupees(summary.payablePaise)],
  ]
  return (
    <>
      <Problem text={error} />
      {rows?.map(([label, value]) => (
        <p className="price" key={label}>
          <span>{label}</span>
          <strong>{value}</strong>
        </p>
      ))}
      <Orders onChange={reload} />
      <Products />
    </>
  )
}

export default function SellerPage() {
  return (
    <div className="card wide">
      <h1>My shop</h1>
      <SignedIn role="SHOP_OWNER">
        <Shop />
      </SignedIn>
    </div>
  )
}
