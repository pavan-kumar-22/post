import { useState } from 'react'
import { tr } from '@shared/i18n/translate.js'
import MaterialRules from './MaterialRules.jsx'
import { call, CATEGORIES, rupees, toPaise, UNITS, useData } from './shared.js'
import { Action, Field, Form, Problem } from './ui.jsx'

const money = { type: 'number', min: '0', step: 'any' }
const size = { type: 'number', min: '0.1', step: 'any' }
const JOB_TYPES = { NEW: 'New construction', REPAIR: 'Repair' }
const METHODS = {
  RATE: 'Rate: a selling price per unit',
  COST_PLUS: 'Cost plus: our cost and a margin',
}
const ANSWERS = {
  TEXT: 'Typed answer',
  NUMBER: 'Number',
  YES_NO: 'Yes or no',
  CHOICE: 'One of some choices',
  PHOTO: 'Photo',
}

function Options({ list }) {
  return Object.entries(list).map(([key, name]) => (
    <option value={key} key={key}>
      {name}
    </option>
  ))
}

/** One price for each material, used by every service that picks it. */
export function Materials({ materials, reload }) {
  return (
    <>
      <h2>Material price list</h2>
      {materials.length === 0 && <p>No materials yet.</p>}
      {materials.map((m) => (
        <details key={m.id}>
          <summary>
            {m.name} {m.nameTe}: {rupees(m.costPaise)} per {m.unit}
          </summary>
          <Form
            button="Change price"
            run={async (v) => {
              await call(
                `/admin/materials/${m.id}`,
                { costPaise: toPaise(v.cost) },
                'PATCH',
              )
              reload()
            }}
          >
            <Field
              label={tr('Our cost per {0} (Rs)', m.unit)}
              name="cost"
              {...money}
              defaultValue={m.costPaise / 100}
            />
          </Form>
          {m.history?.map((entry) => (
            <p className="price" key={entry.at}>
              <span>{new Date(entry.at).toLocaleDateString('en-IN')}</span>
              <span>{rupees(entry.costPaise)}</span>
            </p>
          ))}
        </details>
      ))}
      <Form
        button="Add material"
        run={async (v) => {
          await call('/admin/materials', {
            name: v.name,
            nameTe: v.nameTe,
            unit: v.unit,
            costPaise: toPaise(v.cost),
          })
          reload()
        }}
      >
        <Field label="Material (with size or grade)" name="name" />
        <Field label="Telugu name" name="nameTe" required={false} />
        <Field label="Bought in (sheet, ft, nos, bag, kg)" name="unit" />
        <Field label="Our cost per unit (Rs)" name="cost" {...money} />
      </Form>
    </>
  )
}

/** The words and numbers of a service; the same fields to add and to change. */
function ServiceForm({ item, reload }) {
  const [method, setMethod] = useState(item?.priceMethod ?? 'RATE')

  async function save(v) {
    const body = {
      name: v.name,
      nameTe: v.nameTe,
      description: v.description,
      descriptionTe: v.descriptionTe,
      jobType: v.jobType,
      priceMethod: method,
      ratePaise: toPaise(v.rate ?? (item?.ratePaise ?? 0) / 100),
      marginBps: Math.round(
        Number(v.margin ?? (item?.marginBps ?? 0) / 100) * 100,
      ),
      materialCostPaise: toPaise(v.material),
      labourCostPaise: toPaise(v.labour),
      transportPaise: toPaise(v.transport),
      wastagePct: Number(v.wastage),
      minUnits: Number(v.minUnits),
    }
    if (item) {
      await call(
        `/admin/service-items/${item.id}`,
        { ...body, active: v.active === 'yes' },
        'PATCH',
      )
    } else {
      await call('/admin/service-items', {
        ...body,
        category: v.category,
        unit: v.unit,
      })
    }
    reload()
  }

  return (
    <Form button={item ? 'Save service' : 'Create service'} run={save}>
      {!item && (
        <>
          <h2>New service</h2>
          <label>
            Category
            <select name="category">
              <Options list={CATEGORIES} />
            </select>
          </label>
          <label>
            Measured by
            <select name="unit">
              <Options list={UNITS} />
            </select>
          </label>
        </>
      )}
      <Field label="Name" name="name" defaultValue={item?.name} />
      <Field
        label="Telugu name"
        name="nameTe"
        required={false}
        defaultValue={item?.nameTe}
      />
      <label>
        Description
        <textarea name="description" defaultValue={item?.description} />
      </label>
      <label>
        Telugu description
        <textarea name="descriptionTe" defaultValue={item?.descriptionTe} />
      </label>
      <label>
        Kind of job
        <select name="jobType" defaultValue={item?.jobType ?? 'NEW'}>
          <Options list={JOB_TYPES} />
        </select>
      </label>
      <label>
        How to price
        <select value={method} onChange={(e) => setMethod(e.target.value)}>
          <Options list={METHODS} />
        </select>
      </label>
      {method === 'RATE' ? (
        <Field
          label="Selling price per unit (Rs)"
          name="rate"
          {...money}
          defaultValue={item ? item.ratePaise / 100 : ''}
        />
      ) : (
        <Field
          label="Margin on our cost (%)"
          name="margin"
          {...money}
          defaultValue={item ? item.marginBps / 100 : 20}
        />
      )}
      <Field
        label="Labour cost per unit (Rs)"
        name="labour"
        {...money}
        defaultValue={item ? item.labourCostPaise / 100 : ''}
      />
      <Field
        label="Transport for each job (Rs)"
        name="transport"
        {...money}
        defaultValue={item ? item.transportPaise / 100 : 0}
      />
      <Field
        label="Material cost per unit, if no material rules (Rs)"
        name="material"
        {...money}
        defaultValue={item ? item.materialCostPaise / 100 : 0}
      />
      <Field
        label="Wastage on that cost (%)"
        name="wastage"
        {...money}
        defaultValue={item?.wastagePct ?? 0}
      />
      <Field
        label="Minimum units charged (Rate only)"
        name="minUnits"
        {...money}
        defaultValue={item?.minUnits ?? 0}
      />
      {item && (
        <label>
          Show to customers
          <select name="active" defaultValue={item.active ? 'yes' : 'no'}>
            <option value="yes">Yes</option>
            <option value="no">No</option>
          </select>
        </label>
      )}
    </Form>
  )
}

/** What to ask the customer, or the staff at the site. */
export function Questions({ item, reload }) {
  const [type, setType] = useState('TEXT')
  const save = async (questions) => {
    await call(`/admin/service-items/${item.id}`, { questions }, 'PATCH')
    reload()
  }

  return (
    <>
      <h3>Questions</h3>
      {item.questions.map((q) => (
        <div key={q.key}>
          <p className="price">
            <span>
              {q.label} {q.labelTe}
              {q.options && <small> ({q.options.join(', ')})</small>}
            </span>
            <span>
              {q.ask === 'STAFF' ? 'Staff asks' : 'Customer answers'}
              {q.required && ' · required'}
            </span>
          </p>
          <Action run={() => save(item.questions.filter((x) => x !== q))}>
            Remove question
          </Action>
        </div>
      ))}
      <Form
        button="Add question"
        run={(v) =>
          save([
            ...item.questions,
            {
              key: `q_${Date.now().toString(36)}`,
              label: v.label,
              labelTe: v.labelTe,
              type,
              ...(type === 'CHOICE' && {
                options: v.options
                  .split(',')
                  .map((x) => x.trim())
                  .filter(Boolean),
              }),
              ask: v.ask,
              required: v.required === 'yes',
            },
          ])
        }
      >
        <Field label="Question" name="label" />
        <Field label="Telugu question" name="labelTe" required={false} />
        <label>
          Answer type
          <select value={type} onChange={(e) => setType(e.target.value)}>
            <Options list={ANSWERS} />
          </select>
        </label>
        {type === 'CHOICE' && (
          <Field label="Choices, separated by commas" name="options" />
        )}
        <label>
          Who answers
          <select name="ask">
            <option value="CUSTOMER">Customer, with the request</option>
            <option value="STAFF">Staff, at the site visit</option>
          </select>
        </label>
        <label>
          Must be answered
          <select name="required">
            <option value="no">No</option>
            <option value="yes">Yes</option>
          </select>
        </label>
      </Form>
    </>
  )
}

/** Tries a size: price, our cost, profit and what to buy. */
export function PriceCheck({ item }) {
  const [line, setLine] = useState(null)
  const supply = item.materials.filter((rule) => rule.customerCanSupply)

  return (
    <>
      <h3>Check a price</h3>
      <Form
        button="Work out"
        run={async (v) => {
          const brought = supply
            .filter((_, i) => v[`bring-${i}`])
            .map((rule) => rule.name)
          const result = await call('/admin/price-preview', {
            lines: [
              {
                serviceItemId: item.id,
                ...(v.length && { lengthFt: Number(v.length) }),
                ...(v.width && { widthFt: Number(v.width) }),
                qty: Number(v.qty || 1),
                ...(brought.length && { customerMaterials: brought }),
              },
            ],
          })
          setLine(result.lines[0])
        }}
      >
        {(item.unit === 'SQFT' || item.unit === 'RFT') && (
          <Field label="Length (feet)" name="length" {...size} />
        )}
        {item.unit === 'SQFT' && (
          <Field label="Width (feet)" name="width" {...size} />
        )}
        <Field
          label="Quantity"
          name="qty"
          type="number"
          min="1"
          defaultValue="1"
        />
        {supply.map((rule, i) => (
          <label key={rule.name}>
            <input type="checkbox" name={`bring-${i}`} /> Customer brings{' '}
            {rule.name}
          </label>
        ))}
      </Form>
      {line && (
        <div className="stop">
          {line.materials?.map((m) => (
            <p className="price" key={m.name}>
              <span>
                {m.name}: {m.qty} {m.unit}
              </span>
              <span>
                {m.customerSupplied ? 'customer brings' : rupees(m.costPaise)}
              </span>
            </p>
          ))}
          <p className="price">
            <span>Price before GST</span>
            <strong>{rupees(line.amountPaise)}</strong>
          </p>
          <p className="price">
            <span>Our cost</span>
            <span>{rupees(line.costPaise)}</span>
          </p>
          <p className="price">
            <strong>Profit</strong>
            <strong>{rupees(line.amountPaise - line.costPaise)}</strong>
          </p>
        </div>
      )}
    </>
  )
}

export default function AdminServices() {
  const items = useData('/admin/service-items')
  const materials = useData('/admin/materials')

  return (
    <div className="admin-section">
      <Problem text={items.error ?? materials.error} />
      {materials.data && (
        <Materials materials={materials.data} reload={materials.reload} />
      )}
      <h2>Services</h2>
      {items.data?.length === 0 && <p>No services yet.</p>}
      {items.data?.map((item) => (
        <details key={item.id}>
          <summary>
            {item.name} {item.nameTe} · {JOB_TYPES[item.jobType]} ·{' '}
            {item.priceMethod === 'RATE'
              ? `${rupees(item.ratePaise)} ${UNITS[item.unit]}`
              : `cost + ${item.marginBps / 100}%`}
            {!item.active && ' (hidden)'}
          </summary>
          <ServiceForm item={item} reload={items.reload} />
          <MaterialRules
            item={item}
            list={materials.data ?? []}
            reload={items.reload}
          />
          <Questions item={item} reload={items.reload} />
          <PriceCheck item={item} />
        </details>
      ))}
      <ServiceForm reload={items.reload} />
    </div>
  )
}
