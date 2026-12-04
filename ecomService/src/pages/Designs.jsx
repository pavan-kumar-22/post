import { tr } from '@shared/i18n/translate.js'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { call, fileUrl, rupees, useData } from '@shared/api.js'
import { SERVICES } from '@shared/business.js'
import { PRICE_UNITS } from '@shared/status.js'
import {
  DesignPhoto,
  Empty,
  Field,
  Loading,
  QuoteLines,
  SubmitForm,
} from '@shared/ui.jsx'

const price = (item) =>
  item.priceMethod === 'COST_PLUS'
    ? 'Price from your sizes'
    : `${rupees(item.ratePaise)} ${tr(PRICE_UNITS[item.unit])}`

const serviceOf = (item) =>
  SERVICES.find((service) => service.categories.includes(item.category)) ??
  SERVICES[0]

/** The designs added in the admin website. Shows nothing until there are some. */
export function DesignGrid({ service, title, limit }) {
  const { data } = useData('/service-items')
  const items = data
    ?.filter((item) => !service || service.categories.includes(item.category))
    .slice(0, limit)
  if (!items?.length) return null

  return (
    <section className="mt-8">
      <h2 className="mb-4">{title}</h2>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
        {items.map((item) => (
          <Link
            key={item.id}
            to={`/designs/${item.id}`}
            className="card gap-0 overflow-hidden p-0 text-ink no-underline hover:border-brand-500 sm:p-0"
          >
            <DesignPhoto url={item.images[0]} name={item.name} />
            <span className="flex flex-col gap-1 p-3">
              <strong className="text-sm">{item.name}</strong>
              {item.nameTe && (
                <small className="text-muted" lang="te">
                  {item.nameTe}
                </small>
              )}
              <span className="text-sm font-semibold text-brand-700">
                {price(item)}
              </span>
            </span>
          </Link>
        ))}
      </div>
    </section>
  )
}

function Estimate({ item }) {
  const navigate = useNavigate()
  const [result, setResult] = useState(null)
  const needsLength = item.unit === 'SQFT' || item.unit === 'RFT'
  const feet = {
    type: 'number',
    inputMode: 'decimal',
    min: '0.1',
    step: 'any',
    required: true,
  }

  async function work(v) {
    const brought = item.customerOptions
      .filter((_, index) => v[`bring-${index}`])
      .map((option) => option.name)
    const line = {
      serviceItemId: item.id,
      ...(v.length && { lengthFt: Number(v.length) }),
      ...(v.width && { widthFt: Number(v.width) }),
      qty: Number(v.qty || 1),
      ...(brought.length && { customerMaterials: brought }),
    }
    const quote = await call('/estimate', { body: { lines: [line] } })
    setResult({ line, quote })
  }

  function request() {
    const { line } = result
    const query = new URLSearchParams({
      service: serviceOf(item).slug,
      design: item.id,
      qty: line.qty,
      ...(line.lengthFt && { length: line.lengthFt }),
      ...(line.widthFt && { width: line.widthFt }),
    })
    for (const name of line.customerMaterials ?? []) query.append('bring', name)
    navigate(`/request?${query}`)
  }

  return (
    <section className="card">
      <h2>Get your estimate</h2>
      {/* A changed size makes the old figure wrong, so it is cleared. */}
      <div onChange={() => setResult(null)}>
        <SubmitForm button="Show estimate" run={work}>
          <div className="grid grid-cols-2 gap-3">
            {needsLength && (
              <Field label="Length (feet)" name="length" {...feet} />
            )}
            {item.unit === 'SQFT' && (
              <Field label="Height or width (feet)" name="width" {...feet} />
            )}
            {item.unit !== 'FIXED' && (
              <Field
                label="Quantity"
                name="qty"
                type="number"
                min="1"
                step="1"
                defaultValue="1"
                required
              />
            )}
          </div>
          {item.customerOptions.map((option, index) => (
            <label key={option.name} className="flex-row items-center gap-2">
              <input type="checkbox" name={`bring-${index}`} />I will bring{' '}
              {option.name}
            </label>
          ))}
        </SubmitForm>
      </div>
      {result && (
        <div role="status">
          <QuoteLines quote={result.quote} />
          <p className="note">
            This is an estimate. The final price is fixed after we check your
            site and sizes.
          </p>
          <button
            type="button"
            className="btn btn-accent btn-block"
            onClick={request}
          >
            Request this work
          </button>
        </div>
      )}
    </section>
  )
}

export default function DesignPage() {
  const { id } = useParams()
  const { data, error } = useData('/service-items')
  const [shown, setShown] = useState(0)
  if (!data) {
    return (
      <div className="container-page py-8">
        <Loading error={error} />
      </div>
    )
  }
  const item = data.find((entry) => entry.id === id)
  if (!item) {
    return (
      <div className="container-page py-8">
        <Empty>
          <p>This design is no longer shown.</p>
          <Link to="/services" className="btn btn-primary">
            See services
          </Link>
        </Empty>
      </div>
    )
  }
  const service = serviceOf(item)

  return (
    <div className="container-page py-6">
      <Link to={`/services/${service.slug}`}>← {service.title}</Link>
      <div className="mt-3 grid items-start gap-5 lg:grid-cols-2">
        <div>
          <DesignPhoto
            url={item.images[shown] ?? item.images[0]}
            name={item.name}
            className="aspect-4/3 rounded-card"
          />
          {item.images.length > 1 && (
            <div className="mt-2 grid grid-cols-6 gap-2">
              {item.images.map((url, index) => (
                <button
                  key={url}
                  type="button"
                  className={`cursor-pointer overflow-hidden rounded-control border-2 p-0 ${index === shown ? 'border-brand-600' : 'border-line'}`}
                  aria-label={`Photo ${index + 1}`}
                  aria-pressed={index === shown}
                  onClick={() => setShown(index)}
                >
                  <img
                    src={fileUrl(url)}
                    alt=""
                    className="aspect-square w-full object-cover"
                  />
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="flex flex-col gap-4">
          <div>
            <h1>{item.name}</h1>
            {item.nameTe && (
              <p className="m-0 text-muted" lang="te">
                {item.nameTe}
              </p>
            )}
            <p className="my-2 text-xl font-bold text-brand-700">
              {price(item)}
            </p>
            <p className="m-0 whitespace-pre-line">{item.description}</p>
            {item.descriptionTe && (
              <p className="mt-2 whitespace-pre-line" lang="te">
                {item.descriptionTe}
              </p>
            )}
          </div>
          <Estimate key={item.id} item={item} />
        </div>
      </div>
    </div>
  )
}
