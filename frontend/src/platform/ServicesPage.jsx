import { useState } from 'react'
import { addressFrom } from './address.js'
import AddressFields from './AddressFields.jsx'
import Calculator from './Calculator.jsx'
import { call, CATEGORIES, rupees } from './shared.js'
import { Field, Form, SignedIn } from './ui.jsx'

function RequestVisit({ category, lines }) {
  return (
    <Form
      button="Request site visit"
      run={async (v) => {
        const { id } = await call('/enquiries', {
          category: category || 'OTHER',
          description: v.description,
          estimate: lines.length ? lines : undefined,
          address: addressFrom(v),
        })
        window.location.assign(`/services/${id}`)
      }}
    >
      <Field label="What work do you need?" name="description" minLength={5} />
      <AddressFields />
    </Form>
  )
}

/** The public price page: pick the work, enter feet, ask for a visit. */
export default function ServicesPage() {
  const [category, setCategory] = useState('ROOFING')
  const [lines, setLines] = useState([])
  const [total, setTotal] = useState(null)
  const [asking, setAsking] = useState(false)

  return (
    <div className="card wide">
      <h1>Home services</h1>
      <label>
        Service
        <select
          value={category}
          onChange={(event) => {
            setCategory(event.target.value)
            setLines([])
            setTotal(null)
          }}
        >
          {Object.entries(CATEGORIES).map(([key, name]) => (
            <option value={key} key={key}>
              {name}
            </option>
          ))}
        </select>
      </label>
      <h2>Price by feet</h2>
      <Calculator
        key={category}
        category={category}
        onChange={(next, priced) => {
          setLines(next)
          setTotal(priced?.totalPaise ?? null)
        }}
      />
      {total !== null && (
        <p role="status">
          Estimate: {rupees(total)}. The final price is fixed after we measure
          the site.
        </p>
      )}
      {asking ? (
        <SignedIn>
          <RequestVisit category={category} lines={lines} />
        </SignedIn>
      ) : (
        <button type="button" onClick={() => setAsking(true)}>
          Request a site visit
        </button>
      )}
    </div>
  )
}
