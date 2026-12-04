import { useState } from 'react'
import { call, rupees, toPaise, UNITS, useData } from './shared.js'
import { Field, Form, PriceList, Problem } from './ui.jsx'

/**
 * Adds jobs by size in feet and asks the server for the price. `onChange`
 * receives the lines; `custom` also allows typed charges such as transport.
 */
export default function Calculator({ category, custom, onChange }) {
  const { data: items, error } = useData('/service-items')
  const [itemId, setItemId] = useState('')
  const [lines, setLines] = useState([])
  const [result, setResult] = useState(null)

  const shown = items?.filter((item) => !category || item.category === category)
  const item = shown?.find((entry) => entry.id === itemId) ?? shown?.[0]

  async function update(next) {
    // Priced by the server, so the screen and the quote always agree.
    const priced = next.length ? await call('/estimate', { lines: next }) : null
    setLines(next)
    setResult(priced)
    onChange?.(next, priced)
  }

  const number = { type: 'number', min: '0.1', step: 'any' }

  return (
    <>
      <Problem text={error} />
      {shown?.length === 0 && <p>No prices have been added here yet.</p>}
      {item && (
        <Form
          key={item.id}
          button="Add to estimate"
          run={(v) => {
            const brought = (item.customerOptions ?? [])
              .filter((_, i) => v[`bring-${i}`])
              .map((option) => option.name)
            return update([
              ...lines,
              {
                serviceItemId: item.id,
                ...(v.length && { lengthFt: Number(v.length) }),
                ...(v.width && { widthFt: Number(v.width) }),
                qty: Number(v.qty || 1),
                ...(brought.length && { customerMaterials: brought }),
              },
            ])
          }}
        >
          <label>
            Work
            <select
              value={item.id}
              onChange={(event) => setItemId(event.target.value)}
            >
              {shown.map((entry) => (
                <option value={entry.id} key={entry.id}>
                  {entry.name} {entry.nameTe}
                  {entry.jobType === 'REPAIR' && ' (repair)'} —{' '}
                  {entry.priceMethod === 'COST_PLUS'
                    ? 'price from your sizes'
                    : `${rupees(entry.ratePaise)} ${UNITS[entry.unit]}`}
                </option>
              ))}
            </select>
          </label>
          {(item.unit === 'SQFT' || item.unit === 'RFT') && (
            <Field label="Length (feet)" name="length" {...number} />
          )}
          {item.unit === 'SQFT' && (
            <Field label="Width or height (feet)" name="width" {...number} />
          )}
          {item.unit !== 'FIXED' && (
            <Field
              label="Quantity"
              name="qty"
              type="number"
              min="1"
              step="1"
              defaultValue="1"
            />
          )}
          {item.customerOptions?.map((option, i) => (
            <label key={option.name}>
              <input type="checkbox" name={`bring-${i}`} /> I will bring:{' '}
              {option.name} {option.nameTe}
            </label>
          ))}
          {item.priceMethod !== 'COST_PLUS' && item.minUnits > 0 && (
            <p>Minimum charge: {item.minUnits} units</p>
          )}
        </Form>
      )}
      {custom && (
        <Form
          button="Add charge"
          run={(v) =>
            update([
              ...lines,
              {
                description: v.description,
                qty: 1,
                ratePaise: toPaise(v.amount),
                ...(v.cost !== '' && { costPaise: toPaise(v.cost) }),
              },
            ])
          }
        >
          <Field
            label="Other charge (transport, fittings)"
            name="description"
          />
          <Field
            label="Amount charged (Rs)"
            name="amount"
            {...number}
            min="1"
          />
          <Field
            label="What it costs us (Rs, leave empty if the same)"
            name="cost"
            {...number}
            min="0"
            required={false}
          />
        </Form>
      )}
      {result && (
        <>
          <PriceList quote={result} />
          <button type="button" onClick={() => update([])}>
            Clear estimate
          </button>
        </>
      )}
    </>
  )
}
