import { useState } from 'react'
import { addressFrom } from './address.js'
import AddressFields from './AddressFields.jsx'
import { openCheckout } from './pay.js'
import { call, rupees, useData } from './shared.js'
import { Action, Form, Problem, SignedIn } from './ui.jsx'

const CART = 'cart'

function readCart() {
  try {
    return JSON.parse(localStorage.getItem(CART)) ?? []
  } catch {
    return []
  }
}

/** Delivery choice for each shop, then payment. Prices come from the server. */
function Checkout({ cart, onOrdered }) {
  const [review, setReview] = useState(null)
  const [chosen, setChosen] = useState({})
  const items = cart.map(({ productId, qty }) => ({ productId, qty }))

  if (!review) {
    return (
      <Form
        button="Show delivery options"
        run={async (values) => {
          const address = addressFrom(values)
          const shops = await call('/checkout/options', { items, address })
          setChosen({})
          setReview({ address, shops })
        }}
      >
        <h2>Delivery address</h2>
        <AddressFields />
      </Form>
    )
  }

  const fee = (shop) =>
    shop.delivery.find((option) => option.method === chosen[shop.shopId])
      ?.feePaise
  const ready = review.shops.every((shop) => chosen[shop.shopId])
  const total = review.shops.reduce(
    (sum, shop) => sum + shop.subtotalPaise + shop.taxPaise + (fee(shop) ?? 0),
    0,
  )

  return (
    <>
      {review.shops.map((shop) => (
        <fieldset className="stop" key={shop.shopId}>
          <legend>
            {shop.shopName} · {rupees(shop.subtotalPaise + shop.taxPaise)}
          </legend>
          {shop.delivery.map((option) => (
            <label className="choice" key={option.method}>
              <input
                type="radio"
                name={shop.shopId}
                checked={chosen[shop.shopId] === option.method}
                onChange={() =>
                  setChosen({ ...chosen, [shop.shopId]: option.method })
                }
              />
              <span>
                {option.label} — {rupees(option.feePaise)}
                <br />
                <small>{option.time}</small>
              </span>
            </label>
          ))}
        </fieldset>
      ))}
      <p className="price">
        <strong>To pay</strong>
        <strong>{rupees(total)}</strong>
      </p>
      {ready ? (
        <Action
          run={async () => {
            const order = await call('/orders', {
              items,
              address: review.address,
              delivery: chosen,
            })
            onOrdered()
            // If the payment page fails, the order page offers it again.
            await openCheckout(order).catch(() =>
              window.location.assign(`/orders/${order.orderId}`),
            )
          }}
        >
          Pay with Cashfree
        </Action>
      ) : (
        <p>Choose a delivery option for each shop.</p>
      )}
      <button type="button" onClick={() => setReview(null)}>
        Change address
      </button>
    </>
  )
}

/** The online shop: products from all shops, a cart and checkout. */
export default function StorePage() {
  const [search, setSearch] = useState('')
  const { data: products, error } = useData(
    `/products${search ? `?${new URLSearchParams({ q: search })}` : ''}`,
  )
  const [cart, setCart] = useState(readCart)
  const [buying, setBuying] = useState(false)

  function save(next) {
    setCart(next)
    localStorage.setItem(CART, JSON.stringify(next))
    setBuying(false)
  }

  function setQty(product, qty) {
    const others = cart.filter((line) => line.productId !== product.id)
    save(
      qty > 0
        ? [
            ...others,
            {
              productId: product.id,
              name: product.name,
              pricePaise: product.pricePaise,
              qty,
            },
          ]
        : others,
    )
  }

  return (
    <div className="card wide">
      <h1>Shop</h1>
      <label>
        Search products
        <input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      </label>
      <Problem text={error} />
      {products?.length === 0 && <p>No products found.</p>}
      {products?.map((product) => {
        const qty =
          cart.find((line) => line.productId === product.id)?.qty ?? 0
        return (
          <div className="price" key={product.id}>
            <span>
              {product.imageUrl && (
                <img className="thumb" src={product.imageUrl} alt="" />
              )}
              <strong>{product.name}</strong>
              <br />
              {product.shopName} · {rupees(product.pricePaise)}
              <br />
              <small>
                {product.available > 0
                  ? `${product.available} in stock`
                  : 'Out of stock'}
              </small>
            </span>
            <span className="qty">
              <button
                type="button"
                aria-label={`Remove one ${product.name}`}
                disabled={!qty}
                onClick={() => setQty(product, qty - 1)}
              >
                −
              </button>
              {qty}
              <button
                type="button"
                aria-label={`Add one ${product.name}`}
                disabled={qty >= Math.min(product.available, 100)}
                onClick={() => setQty(product, qty + 1)}
              >
                +
              </button>
            </span>
          </div>
        )
      })}

      <h2>Cart</h2>
      {cart.length === 0 && <p>Your cart is empty.</p>}
      {cart.map((line) => (
        <p className="price" key={line.productId}>
          <span>
            {line.name} × {line.qty}{' '}
            <button
              type="button"
              className="link"
              onClick={() => setQty({ id: line.productId }, 0)}
            >
              Remove
            </button>
          </span>
          <strong>{rupees(line.pricePaise * line.qty)}</strong>
        </p>
      ))}
      {cart.length > 0 &&
        (buying ? (
          <SignedIn>
            <Checkout
              cart={cart}
              onOrdered={() => localStorage.removeItem(CART)}
            />
          </SignedIn>
        ) : (
          <button type="button" onClick={() => setBuying(true)}>
            Checkout
          </button>
        ))}
    </div>
  )
}
