import { useState } from 'react'
import Calculator from './Calculator.jsx'
import { call, rupees, toPaise } from './shared.js'
import { Action, Field, Form, PriceList } from './ui.jsx'

// Parts of a job page used by both field staff and the office.

export function Customer({ job }) {
  const { address } = job
  return (
    <>
      <p>{job.description}</p>
      <p>
        {address.name} · <a href={`tel:${address.phone}`}>{address.phone}</a>
        <br />
        {address.street}, {address.city} {address.pincode}
        <br />
        <a
          href={`https://www.google.com/maps?q=${address.lat},${address.lng}`}
          target="_blank"
          rel="noreferrer"
        >
          Open map
        </a>
      </p>
      {job.estimate && (
        <>
          <h2>Customer's estimate</h2>
          <PriceList quote={job.estimate} />
        </>
      )}
      {job.measurements.map((m, index) => (
        <p className="price" key={index}>
          <span>
            {m.name} {m.note}
          </span>
          <span>
            {m.lengthFt} ft{m.widthFt ? ` × ${m.widthFt} ft` : ''} × {m.qty}
          </span>
        </p>
      ))}
      {job.quote && (
        <>
          <h2>Quote</h2>
          <PriceList quote={job.quote} />
        </>
      )}
    </>
  )
}

export function QuoteBuilder({ path, reload }) {
  const [lines, setLines] = useState([])
  return (
    <>
      <h2>Make the quote</h2>
      <Calculator custom onChange={setLines} />
      {lines.length > 0 && (
        <Action
          run={async () => {
            await call(path, { lines })
            reload()
          }}
        >
          Save quote
        </Action>
      )}
    </>
  )
}

/** What to buy and carry for the job. Costs show only to the office. */
export function MaterialList({ items }) {
  if (!items?.length) return null
  const priced = items[0].costPaise !== undefined
  const total = items.reduce((sum, item) => sum + (item.costPaise ?? 0), 0)

  return (
    <section className="printable">
      <h2>Material list</h2>
      <table>
        <thead>
          <tr>
            <th>Material</th>
            <th>Quantity</th>
            {priced && <th>Rate</th>}
            {priced && <th>Cost</th>}
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <tr
              key={`${item.name}-${item.unit}-${item.unitCostPaise}-${item.customerSupplied}`}
            >
              <td>
                {item.name}
                {item.customerSupplied && ' (customer brings)'}
              </td>
              <td>
                {item.qty} {item.unit}
              </td>
              {priced && <td>{rupees(item.unitCostPaise)}</td>}
              {priced && <td>{rupees(item.costPaise)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
      {priced && <p>Material total: {rupees(total)}</p>}
      <button type="button" onClick={() => window.print()}>
        Print material list
      </button>
    </section>
  )
}

export function ExpenseForm({ path, reload }) {
  return (
    <Form
      button="Add expense"
      run={async (v) => {
        await call(path, {
          type: v.type,
          note: v.note,
          amountPaise: toPaise(v.amount),
        })
        reload?.()
      }}
    >
      <h2>Money spent</h2>
      <label>
        Type
        <select name="type">
          <option value="MATERIAL">Material</option>
          <option value="LABOUR">Labour</option>
          <option value="TRANSPORT">Transport</option>
          <option value="OTHER">Other</option>
        </select>
      </label>
      <Field
        label="Amount (Rs)"
        name="amount"
        type="number"
        min="1"
        step="any"
      />
      <Field label="Note" name="note" />
    </Form>
  )
}

export function Costing({ data }) {
  const rows = [
    ['Sales (without GST)', data.salesPaise],
    ['Received from customer', data.receivedPaise],
    ['Expected cost', data.estimatedCostPaise],
    ['Expected profit', data.estimatedProfitPaise],
    ['Actual cost so far', data.actualCostPaise],
    ['Sales minus actual cost', data.actualProfitPaise],
  ]
  return (
    <>
      <h2>Cost and profit</h2>
      {rows.map(([label, value]) => (
        <p className="price" key={label}>
          <span>{label}</span>
          <strong>{rupees(value)}</strong>
        </p>
      ))}
      {data.expenses.map((item, index) => (
        <p className="price" key={index}>
          <span>
            {item.type}: {item.note}
          </span>
          <span>{rupees(item.amountPaise)}</span>
        </p>
      ))}
    </>
  )
}
