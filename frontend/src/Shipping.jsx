import { Fragment, useEffect, useState } from 'react'
import { api } from './api.js'

/** Runs a request from a form and keeps its result and error. */
function useRequest(run) {
  const [state, setState] = useState({})

  async function submit(event) {
    event.preventDefault()
    const values = Object.fromEntries(new FormData(event.currentTarget))
    setState({ busy: true })
    try {
      setState({ data: await run(values) })
    } catch (err) {
      setState({ error: err.message })
    }
  }

  return [state, submit]
}

function Field({ label, name, ...props }) {
  return (
    <label>
      {label}
      <input name={name} required {...props} />
    </label>
  )
}

function Submit({ busy, error, children }) {
  return (
    <>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <button type="submit" disabled={busy}>
        {busy ? 'Please wait…' : children}
      </button>
    </>
  )
}

const pincode = { pattern: '[1-9][0-9]{5}', title: '6-digit pincode' }
const decimal = { type: 'number', min: '0.1', step: 'any' }

function CourierCheck({ provider }) {
  const [{ data, ...state }, submit] = useRequest((values) => {
    const query = new URLSearchParams({ ...values, provider })
    return api(`/shipping/serviceability?${query}`)
  })

  return (
    <form className="card" onSubmit={submit}>
      <h2>Check couriers</h2>
      <Field label="Pickup pincode" name="pickupPostcode" {...pincode} />
      <Field label="Delivery pincode" name="deliveryPostcode" {...pincode} />
      <Field label="Weight (kg)" name="weight" {...decimal} />
      <label>
        Cash on delivery
        <select name="cod">
          <option value="false">No</option>
          <option value="true">Yes</option>
        </select>
      </label>
      <Submit {...state}>Check couriers</Submit>
      {data?.message && <p role="status">{data.message}</p>}
      {data?.couriers.map((courier) => (
        <p className="price" key={courier.id}>
          <span>
            {courier.name}
            <br />
            {courier.estimatedDelivery}
          </span>
          <strong>
            {courier.rate === undefined
              ? 'Rate unavailable'
              : `INR ${courier.rate}`}
          </strong>
        </p>
      ))}
    </form>
  )
}

function CreateOrder({ provider, company }) {
  const [{ data, ...state }, submit] = useRequest((v) =>
    api('/shipping/orders', {
      method: 'POST',
      body: JSON.stringify({
        provider,
        customer: {
          name: v.name,
          email: v.email,
          phone: v.phone,
          address: v.address,
          city: v.city,
          state: v.state,
          pincode: v.pincode,
        },
        item: { name: v.item, sku: v.sku, units: v.units, price: v.price },
        parcel: {
          length: v.length,
          breadth: v.breadth,
          height: v.height,
          weight: v.weight,
        },
        paymentMethod: v.paymentMethod,
      }),
    }),
  )

  return (
    <form className="card" onSubmit={submit}>
      <h2>Create order</h2>
      {company.mode === 'live' && (
        <p className="error">
          This creates a real order in your {company.name} account.
        </p>
      )}
      <Field label="Customer name" name="name" />
      <Field label="Email" name="email" type="email" />
      <Field
        label="Mobile number"
        name="phone"
        pattern="[6-9][0-9]{9}"
        title="10-digit Indian mobile number"
      />
      <Field label="Address" name="address" />
      <Field label="City" name="city" />
      <Field label="State" name="state" />
      <Field label="Pincode" name="pincode" {...pincode} />
      <Field label="Item name" name="item" />
      <Field label="SKU" name="sku" />
      <Field label="Quantity" name="units" type="number" min="1" step="1" />
      <Field label="Price per item (INR)" name="price" {...decimal} />
      <Field label="Length (cm)" name="length" {...decimal} min="0.5" />
      <Field label="Breadth (cm)" name="breadth" {...decimal} min="0.5" />
      <Field label="Height (cm)" name="height" {...decimal} min="0.5" />
      <Field label="Weight (kg)" name="weight" {...decimal} />
      <label>
        Payment
        <select name="paymentMethod">
          <option>Prepaid</option>
          <option>COD</option>
        </select>
      </label>
      <Submit {...state}>Create order</Submit>
      {data && (
        <p role="status" className="order-id">
          Created {data.orderId}. Shipment {data.shipmentId}, status{' '}
          {data.status}.{data.awb && ` Track it with AWB ${data.awb}.`}
        </p>
      )}
    </form>
  )
}

function Track({ provider }) {
  const [{ data, ...state }, submit] = useRequest(({ awb }) => {
    const id = encodeURIComponent(awb.trim())
    return api(`/shipping/track/${id}?provider=${provider}`)
  })

  return (
    <form className="card" onSubmit={submit}>
      <h2>Track shipment</h2>
      <Field label="AWB number" name="awb" />
      <Submit {...state}>Track</Submit>
      {data && (
        <>
          <p role="status">Status: {data.status}</p>
          {data.message && <p>{data.message}</p>}
          {data.activities.map((item, index) => (
            <p className="price" key={index}>
              <span>
                {item.activity}
                <br />
                {item.location}
              </span>
              <span>{item.date}</span>
            </p>
          ))}
          {data.trackUrl && (
            <a href={data.trackUrl} target="_blank" rel="noreferrer">
              Open tracking page
            </a>
          )}
        </>
      )}
    </form>
  )
}

const modeNote = ({ name, mode }) =>
  ({
    test: `TEST MODE: all results are sample data. Nothing is sent to ${name}.`,
    staging: `STAGING MODE: requests go to the ${name} test server.`,
    live: `LIVE MODE: requests go to your real ${name} account.`,
  })[mode] ?? `The ${name} service is not running.`

export default function Shipping() {
  const [companies, setCompanies] = useState([])
  const [provider, setProvider] = useState(
    () => localStorage.getItem('shippingProvider') ?? 'shiprocket',
  )
  const [error, setError] = useState('')

  useEffect(() => {
    api('/shipping/providers')
      .then(setCompanies)
      .catch((err) => setError(err.message))
  }, [])

  function choose(id) {
    setProvider(id)
    localStorage.setItem('shippingProvider', id)
  }

  const company = companies.find((item) => item.id === provider) ?? companies[0]

  return (
    <div className="stack">
      <h1>Shipping</h1>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {company && (
        <>
          <fieldset className="providers">
            <legend>Choose your shipping company</legend>
            {companies.map((item) => (
              <label key={item.id}>
                <input
                  type="radio"
                  name="provider"
                  checked={item.id === company.id}
                  onChange={() => choose(item.id)}
                />
                {item.name}
              </label>
            ))}
          </fieldset>
          <p role="status">{modeNote(company)}</p>
          {/* The key clears earlier results when the company changes. */}
          <Fragment key={company.id}>
            <CourierCheck provider={company.id} />
            <CreateOrder provider={company.id} company={company} />
            <Track provider={company.id} />
          </Fragment>
        </>
      )}
    </div>
  )
}
