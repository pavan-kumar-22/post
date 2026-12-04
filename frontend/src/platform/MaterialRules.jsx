import { useState } from 'react'
import { tr } from '@shared/i18n/translate.js'
import { call, rupees, toPaise } from './shared.js'
import { Action, Field, Form } from './ui.jsx'

const BASES = {
  SHEETS: {
    name: 'Sheets covering the area',
    value: 'Width one sheet covers (ft)',
    value2: 'Sheet length (ft)',
  },
  ROWS: { name: 'Pipe rows across the width', value: 'Row spacing (ft)' },
  POSTS: {
    name: 'Posts along the length',
    value: 'Post spacing (ft)',
    value2: 'Amount for each post',
  },
  PER_UNIT: {
    name: 'For every sq ft, ft or piece',
    value: 'Amount for each unit',
  },
  PER_JOB: { name: 'Once per job', value: 'Amount' },
  FORMULA: { name: 'My own formula' },
}

const ALLOWED = {
  SQFT: ['SHEETS', 'ROWS', 'PER_UNIT', 'PER_JOB', 'FORMULA'],
  RFT: ['POSTS', 'PER_UNIT', 'PER_JOB', 'FORMULA'],
  PIECE: ['PER_UNIT', 'PER_JOB', 'FORMULA'],
  FIXED: ['PER_JOB', 'FORMULA'],
}

const rule = (name, unit, basis, value, value2) => ({
  name,
  unit,
  basis,
  value,
  value2,
  wastagePct: 0,
  unitCostPaise: 0,
})

// Starting points only: sizes differ between suppliers and jobs.
const STARTERS = {
  SQFT: {
    label: 'Load roofing starter list',
    rules: [
      rule('Roofing sheet', 'sheet', 'SHEETS', 3.5, 12),
      rule('Purlin pipe', 'ft', 'ROWS', 4),
      rule('Self-drilling screws', 'nos', 'PER_UNIT', 0.5),
    ],
  },
  RFT: {
    label: 'Load fencing starter list',
    rules: [
      rule('Fencing post', 'nos', 'POSTS', 8, 1),
      rule('Cement for posts', 'bag', 'POSTS', 8, 0.5),
      rule('Fencing wire (3 rows)', 'ft', 'PER_UNIT', 3),
    ],
  },
}

const FORMULA_HELP =
  'Use length, width, qty, units, area, perimeter, + - * /, ceil( ), max( , )'

function describe(r) {
  if (r.basis === 'FORMULA') return `formula: ${r.formula}`
  if (r.basis === 'SHEETS')
    return `sheet ${r.value} ft wide, ${r.value2} ft long`
  if (r.basis === 'ROWS') return `a row every ${r.value} ft`
  if (r.basis === 'POSTS') {
    return `post every ${r.value} ft, ${r.value2 ?? 1} each`
  }
  return r.basis === 'PER_JOB'
    ? `${r.value} per job`
    : `${r.value} per measured unit`
}

/** The material rules of one work type in the rate card. */
export default function MaterialRules({ item, list, reload }) {
  const allowed = ALLOWED[item.unit]
  const [basis, setBasis] = useState(allowed[0])
  const [materialId, setMaterialId] = useState('')
  const chosen = list.find((m) => m.id === materialId)
  const starter = STARTERS[item.unit]
  const info = BASES[basis]
  const number = { type: 'number', min: '0', step: 'any' }

  const save = async (materials) => {
    await call(`/admin/service-items/${item.id}`, { materials }, 'PATCH')
    reload()
  }

  return (
    <>
      <h2>Material rules</h2>
      {item.materials.length === 0 && starter && (
        <>
          <p>
            Example sizes with no costs. Change them to match your work, and
            enter your costs.
          </p>
          <Action run={() => save(starter.rules)}>{starter.label}</Action>
        </>
      )}
      {item.materials.map((r, index) => (
        <div key={`${r.name}-${index}`}>
          <p className="price">
            <span>
              <strong>{r.name}</strong>
              <br />
              {describe(r)} · wastage {r.wastagePct}%
              {r.customerCanSupply && ' · customer may bring it'}
            </span>
            <span>
              {rupees(
                list.find((m) => m.id === r.materialId)?.costPaise ??
                  r.unitCostPaise,
              )}{' '}
              per {r.unit}
              {r.materialId && <small> (price list)</small>}
            </span>
          </p>
          <Form
            button="Update cost and size"
            run={(v) =>
              save(
                item.materials.map((old, i) =>
                  i === index
                    ? {
                        ...old,
                        ...(v.value && { value: Number(v.value) }),
                        ...(v.value2 && { value2: Number(v.value2) }),
                        ...(v.formula && { formula: v.formula }),
                        wastagePct: Number(v.wastage),
                        ...(v.cost && { unitCostPaise: toPaise(v.cost) }),
                        customerCanSupply: v.bring === 'yes',
                      }
                    : old,
                ),
              )
            }
          >
            {r.basis === 'FORMULA' ? (
              <Field
                label={FORMULA_HELP}
                name="formula"
                defaultValue={r.formula}
              />
            ) : (
              <Field
                label={BASES[r.basis].value}
                name="value"
                {...number}
                defaultValue={r.value}
              />
            )}
            {BASES[r.basis].value2 && (
              <Field
                label={BASES[r.basis].value2}
                name="value2"
                {...number}
                defaultValue={r.value2}
              />
            )}
            <Field
              label="Wastage %"
              name="wastage"
              {...number}
              defaultValue={r.wastagePct}
            />
            {!r.materialId && (
              <Field
                label={tr('Cost per {0} (Rs)', r.unit)}
                name="cost"
                {...number}
                defaultValue={r.unitCostPaise / 100}
              />
            )}
            <label>
              Customer may bring it
              <select
                name="bring"
                defaultValue={r.customerCanSupply ? 'yes' : 'no'}
              >
                <option value="no">No</option>
                <option value="yes">Yes</option>
              </select>
            </label>
          </Form>
          <Action
            run={() => save(item.materials.filter((_, i) => i !== index))}
          >
            Remove {r.name}
          </Action>
        </div>
      ))}
      <Form
        button="Add material"
        run={(v) =>
          save([
            ...item.materials,
            {
              ...(chosen
                ? {
                    materialId: chosen.id,
                    name: chosen.name,
                    nameTe: chosen.nameTe,
                    unit: chosen.unit,
                    unitCostPaise: chosen.costPaise,
                  }
                : {
                    name: v.name,
                    unit: v.unit,
                    unitCostPaise: toPaise(v.cost),
                  }),
              basis,
              ...(v.value && { value: Number(v.value) }),
              ...(v.value2 && { value2: Number(v.value2) }),
              ...(v.formula && { formula: v.formula }),
              wastagePct: Number(v.wastage),
              customerCanSupply: v.bring === 'yes',
            },
          ])
        }
      >
        <label>
          Material
          <select
            value={materialId}
            onChange={(event) => setMaterialId(event.target.value)}
          >
            <option value="">Not in the price list: type it</option>
            {list.map((m) => (
              <option value={m.id} key={m.id}>
                {m.name} ({rupees(m.costPaise)} per {m.unit})
              </option>
            ))}
          </select>
        </label>
        {!chosen && (
          <>
            <Field label="Material name" name="name" />
            <Field label="Bought in (sheet, ft, nos, bag, kg)" name="unit" />
          </>
        )}
        <label>
          How to count it
          <select
            value={basis}
            onChange={(event) => setBasis(event.target.value)}
          >
            {allowed.map((key) => (
              <option value={key} key={key}>
                {BASES[key].name}
              </option>
            ))}
          </select>
        </label>
        {basis === 'FORMULA' ? (
          <Field label={FORMULA_HELP} name="formula" />
        ) : (
          <Field label={info.value} name="value" {...number} />
        )}
        {info.value2 && <Field label={info.value2} name="value2" {...number} />}
        <Field label="Wastage %" name="wastage" {...number} defaultValue="0" />
        {!chosen && (
          <Field label="Cost per unit bought (Rs)" name="cost" {...number} />
        )}
        <label>
          Customer may bring it
          <select name="bring">
            <option value="no">No</option>
            <option value="yes">Yes</option>
          </select>
        </label>
      </Form>
    </>
  )
}
