import { useState } from 'react'
import { call, fileUrl, rupees, toPaise, uploadPhoto } from '@shared/api.js'
import { CATEGORY_NAMES, PRICE_UNITS } from '@shared/status.js'
import { ErrorNote } from '@shared/ui.jsx'

const CATEGORIES = [
  'FENCING',
  'ROOFING',
  'CARPENTRY',
  'DOORS_WINDOWS',
  'FURNITURE',
]
const MAX_PHOTOS = 6

const start = (item) => ({
  category: item?.category ?? 'FENCING',
  unit: item?.unit ?? 'SQFT',
  jobType: item?.jobType ?? 'NEW',
  priceMethod: item?.priceMethod ?? 'RATE',
  name: item?.name ?? '',
  nameTe: item?.nameTe ?? '',
  description: item?.description ?? '',
  descriptionTe: item?.descriptionTe ?? '',
  rate: item ? item.ratePaise / 100 : '',
  margin: item ? item.marginBps / 100 : 20,
  material: item ? item.materialCostPaise / 100 : '',
  labour: item ? item.labourCostPaise / 100 : '',
  wastage: item?.wastagePct ?? 0,
  transport: item ? item.transportPaise / 100 : 0,
  minUnits: item?.minUnits ?? 0,
  active: item?.active ?? true,
})

function PhotoUpload({ images, onChange }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function add(event) {
    const files = [...event.target.files].slice(0, MAX_PHOTOS - images.length)
    event.target.value = ''
    setBusy(true)
    setError('')
    const added = []
    try {
      for (const file of files) added.push(await uploadPhoto(file))
    } catch (err) {
      setError(err.message)
    }
    onChange([...images, ...added])
    setBusy(false)
  }

  return (
    <div className="flex flex-col gap-2">
      <label>
        Photos (the first one is shown on the cards)
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple
          disabled={busy || images.length >= MAX_PHOTOS}
          onChange={add}
        />
      </label>
      {busy && <p role="status">Uploading…</p>}
      <ErrorNote text={error} />
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
        {images.map((url, index) => (
          <figure key={url} className="m-0 flex flex-col gap-1">
            <img
              src={fileUrl(url)}
              alt={`Design ${index + 1}`}
              className="aspect-square w-full rounded-control border border-line object-cover"
            />
            {index > 0 && (
              <button
                type="button"
                className="btn btn-outline min-h-8 px-1 text-xs"
                onClick={() =>
                  onChange([url, ...images.filter((other) => other !== url)])
                }
              >
                Make first
              </button>
            )}
            <button
              type="button"
              className="btn btn-outline min-h-8 px-1 text-xs"
              onClick={() => onChange(images.filter((other) => other !== url))}
            >
              Remove
            </button>
          </figure>
        ))}
      </div>
    </div>
  )
}

/** Adds a design, or changes one: what customers see, then our own costs. */
export default function DesignForm({ item, onSaved }) {
  const [v, setValues] = useState(() => start(item))
  const [images, setImages] = useState(item?.images ?? [])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)

  const bind = (key) => ({
    value: v[key],
    onChange: (event) => {
      setSaved(false)
      setValues({ ...v, [key]: event.target.value })
    },
  })
  const number = { type: 'number', min: '0', step: 'any', inputMode: 'decimal' }
  const byRate = v.priceMethod === 'RATE'
  const unit = PRICE_UNITS[v.unit]
  const cost =
    Number(v.material) * (1 + Number(v.wastage) / 100) + Number(v.labour)

  async function submit(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    setSaved(false)
    const body = {
      name: v.name,
      nameTe: v.nameTe,
      description: v.description,
      descriptionTe: v.descriptionTe,
      jobType: v.jobType,
      priceMethod: v.priceMethod,
      ratePaise: toPaise(v.rate || 0),
      marginBps: Math.round(Number(v.margin) * 100),
      materialCostPaise: toPaise(v.material || 0),
      labourCostPaise: toPaise(v.labour || 0),
      wastagePct: Number(v.wastage),
      transportPaise: toPaise(v.transport || 0),
      minUnits: Number(v.minUnits),
      images,
    }
    try {
      const row = item
        ? await call(`/admin/service-items/${item.id}`, {
            method: 'PATCH',
            body: { ...body, active: String(v.active) === 'true' },
          })
        : await call('/admin/service-items', {
            body: { ...body, category: v.category, unit: v.unit },
          })
      setSaved(true)
      onSaved?.(row)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="flex flex-col gap-4" onSubmit={submit}>
      <section className="card">
        <h2>What customers see</h2>
        <PhotoUpload images={images} onChange={setImages} />
        <div className="grid-form">
          <label>
            Name
            <input name="name" required {...bind('name')} />
          </label>
          <label>
            Telugu name
            <input name="nameTe" lang="te" {...bind('nameTe')} />
          </label>
          {!item && (
            <>
              <label>
                Category
                <select name="category" {...bind('category')}>
                  {CATEGORIES.map((key) => (
                    <option key={key} value={key}>
                      {CATEGORY_NAMES[key]}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Price is
                <select name="unit" {...bind('unit')}>
                  {Object.entries(PRICE_UNITS).map(([key, name]) => (
                    <option key={key} value={key}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
            </>
          )}
          <label>
            Kind of work
            <select name="jobType" {...bind('jobType')}>
              <option value="NEW">New work</option>
              <option value="REPAIR">Repair</option>
            </select>
          </label>
          <label>
            How to price
            <select name="priceMethod" {...bind('priceMethod')}>
              <option value="RATE">My selling price</option>
              <option value="COST_PLUS">My cost plus a margin</option>
            </select>
          </label>
          {byRate ? (
            <label>
              Selling price {unit} (Rs)
              <input name="rate" required {...number} {...bind('rate')} />
            </label>
          ) : (
            <label>
              Margin on my cost (%)
              <input name="margin" required {...number} {...bind('margin')} />
            </label>
          )}
          {item && (
            <label>
              Show on the website
              <select name="active" {...bind('active')}>
                <option value="true">Yes</option>
                <option value="false">No</option>
              </select>
            </label>
          )}
        </div>
        <label>
          Details (material, thickness, height, what is included)
          <textarea name="description" {...bind('description')} />
        </label>
        <label>
          Details in Telugu
          <textarea name="descriptionTe" lang="te" {...bind('descriptionTe')} />
        </label>
      </section>

      <section className="card">
        <h2>My cost (customers never see this)</h2>
        <div className="grid-form">
          <label>
            Material cost {unit} (Rs)
            <input name="material" {...number} {...bind('material')} />
          </label>
          <label>
            Labour cost {unit} (Rs)
            <input name="labour" {...number} {...bind('labour')} />
          </label>
          <label>
            Material wastage (%)
            <input name="wastage" {...number} {...bind('wastage')} />
          </label>
          <label>
            Transport for each job (Rs)
            <input name="transport" {...number} {...bind('transport')} />
          </label>
          {byRate && (
            <label>
              Smallest size charged
              <input name="minUnits" {...number} {...bind('minUnits')} />
            </label>
          )}
        </div>
        {byRate && Number(v.rate) > 0 && (
          <p className="note m-0">
            Cost {rupees(toPaise(cost))} · profit{' '}
            <strong>{rupees(toPaise(Number(v.rate) - cost))}</strong> {unit}
            {item?.materials.length > 0 &&
              ' (your material rules below give the exact figure)'}
          </p>
        )}
      </section>

      <ErrorNote text={error} />
      {saved && (
        <p className="note m-0" role="status">
          Saved. The website shows it now.
        </p>
      )}
      <button type="submit" className="btn btn-primary" disabled={busy}>
        {busy ? 'Saving…' : item ? 'Save changes' : 'Add design'}
      </button>
    </form>
  )
}
