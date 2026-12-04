import { tr } from '@shared/i18n/translate.js'
import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { call, getToken, rupees, uploadPhoto, useData } from '@shared/api.js'
import { SERVICES } from '@shared/business.js'
import { UNIT_NAMES } from '@shared/status.js'
import {
  DesignPhoto,
  ErrorNote,
  Field,
  Loading,
  PageTitle,
  SignInForm,
} from '@shared/ui.jsx'

const SIZE_NAMES = { length: 'Length', width: 'Width', height: 'Height' }
const MAX_PHOTOS = 10
// Photos are made smaller before sending, so large phone photos are fine.
const MAX_BYTES = 15 * 1024 * 1024

function PhotoPicker({ label, hint, photos, onChange, room }) {
  const [error, setError] = useState('')

  function add(event) {
    const files = [...event.target.files]
    event.target.value = ''
    const good = files.filter((file) => file.size <= MAX_BYTES)
    setError(
      good.length < files.length
        ? 'Each photo must be smaller than 15 MB'
        : good.length > room
          ? tr('You can add up to {0} photos', MAX_PHOTOS)
          : '',
    )
    onChange([
      ...photos,
      ...good
        .slice(0, room)
        .map((file) => ({ file, preview: URL.createObjectURL(file) })),
    ])
  }

  return (
    <div>
      <label>
        {label}
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple
          onChange={add}
        />
        <small className="font-normal text-muted">{hint}</small>
      </label>
      <ErrorNote text={error} />
      <div className="mt-2 flex flex-wrap gap-2">
        {photos.map((photo, index) => (
          <div key={photo.preview} className="relative">
            <img
              src={photo.preview}
              alt={photo.file.name}
              className="size-20 rounded-control object-cover"
            />
            <button
              type="button"
              className="absolute -top-2 -right-2 size-7 cursor-pointer rounded-full border border-line bg-surface font-bold"
              aria-label={`Remove ${photo.file.name}`}
              onClick={() => onChange(photos.filter((_, i) => i !== index))}
            >
              ×
            </button>
          </div>
        ))}
      </div>
    </div>
  )
}

/** The design picked on its page, with the sizes and what they come to. */
function Chosen({ design, params }) {
  const size = [params.get('length'), params.get('width')]
    .filter(Boolean)
    .map((value) => `${value} ft`)
    .join(' × ')
  const [estimate, setEstimate] = useState(null)
  const line = JSON.stringify(designLine(design, params))

  useEffect(() => {
    call('/estimate', { body: { lines: [JSON.parse(line)] } })
      .then(setEstimate)
      .catch(() => setEstimate(null))
  }, [line])

  return (
    <div className="card mb-4 flex-row items-center">
      <div className="w-24 shrink-0 overflow-hidden rounded-control">
        <DesignPhoto
          url={design.images[0]}
          name={design.name}
          className="aspect-square"
        />
      </div>
      <div className="min-w-0">
        <strong className="block">{design.name}</strong>
        <small className="block text-muted">
          {size}
          {size && ' · '}quantity {params.get('qty') || 1}
        </small>
        {estimate && (
          <strong className="text-brand-700">
            Estimate {rupees(estimate.totalPaise)}
          </strong>
        )}
        <Link to={`/designs/${design.id}`} className="block text-sm">
          Change sizes
        </Link>
      </div>
    </div>
  )
}

function Done({ request }) {
  return (
    <div className="container-page py-12">
      <div className="card mx-auto max-w-lg items-center text-center">
        <span className="grid size-14 place-items-center rounded-full bg-brand-100 text-2xl text-brand-700">
          ✓
        </span>
        <h1>Request submitted</h1>
        <p className="m-0">
          Request ID: <strong>{request.requestNo}</strong>
        </p>
        <p className="m-0 text-muted">
          Thank you. Our team will review your requirements and contact you.
        </p>
        <div className="flex flex-wrap justify-center gap-2">
          <Link to={`/requests/${request.id}`} className="btn btn-primary">
            View request
          </Link>
          <Link to="/" className="btn btn-outline">
            Home
          </Link>
        </div>
      </div>
    </div>
  )
}

/** The line to price when the customer came from a design. */
function designLine(item, params) {
  const number = (key) => Number(params.get(key)) || undefined
  const brought = params.getAll('bring')
  return {
    serviceItemId: item.id,
    lengthFt: number('length'),
    widthFt: number('width'),
    qty: number('qty') ?? 1,
    ...(brought.length && { customerMaterials: brought }),
  }
}

export default function RequestForm() {
  const [params, setParams] = useSearchParams()
  const designId = params.get('design')
  const designs = useData('/service-items')
  const design = designs.data?.find((item) => item.id === designId)
  const service =
    SERVICES.find((entry) => entry.slug === params.get('service')) ??
    SERVICES[0]
  const [site, setSite] = useState([])
  const [reference, setReference] = useState([])
  const [waiting, setWaiting] = useState(null)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [created, setCreated] = useState(null)
  const room = MAX_PHOTOS - site.length - reference.length

  async function send(v) {
    setError('')
    try {
      const photos = []
      const all = [
        ...site.map((p) => [p, 'SITE']),
        ...reference.map((p) => [p, 'REFERENCE']),
      ]
      for (const [index, [photo, kind]] of all.entries()) {
        setBusy(tr('Uploading photo {0} of {1}…', index + 1, all.length))
        // A photo already sent is not sent again after a failed try.
        photo.url ??= await uploadPhoto(photo.file)
        photos.push({ kind, url: photo.url })
      }
      setBusy('Sending your request…')
      const work = design
        ? { name: design.name, category: design.category }
        : (service.workTypes.find((entry) => entry.name === v.workType) ??
          service.workTypes[0])
      const number = (value) => (value ? Number(value) : undefined)
      const extra = v.description.trim()
      setCreated(
        await call('/enquiries', {
          body: {
            category: work.category,
            description: extra.length >= 5 ? extra : `${work.name} ${extra}`,
            address: {
              name: v.name,
              phone: v.phone,
              street: v.street,
              city: v.city,
              state: v.state,
              pincode: v.pincode,
            },
            details: {
              workType: work.name,
              jobType: v.jobType,
              material: v.material,
              design: v.design,
              finish: v.finish,
              length: number(v.length),
              width: number(v.width),
              height: number(v.height),
              quantity: number(v.quantity),
              unit: v.unit,
              email: v.email,
              preferredVisitAt: v.visit
                ? new Date(`${v.visit}T10:00:00+05:30`).toISOString()
                : undefined,
            },
            photos,
            ...(design && { estimate: [designLine(design, params)] }),
          },
        }),
      )
    } catch (err) {
      setError(err.message)
      if (err.status === 401) setWaiting(v)
    } finally {
      setBusy('')
    }
  }

  function submit(event) {
    event.preventDefault()
    const values = Object.fromEntries(new FormData(event.currentTarget))
    if (getToken()) send(values)
    else setWaiting(values)
  }

  if (created) return <Done request={created} />
  if (designId && !designs.data) {
    return (
      <div className="container-page py-8">
        <Loading error={designs.error} />
      </div>
    )
  }

  return (
    <div className="container-page max-w-3xl py-8">
      <PageTitle
        title="Request a quotation"
        text="Tell us what you need. Approximate sizes are fine."
      />

      {design ? (
        <Chosen design={design} params={params} />
      ) : (
        <div className="mb-4 grid grid-cols-2 gap-2" role="group">
          {SERVICES.map((entry) => (
            <button
              key={entry.slug}
              type="button"
              className={`btn ${entry.slug === service.slug ? 'btn-primary' : 'btn-outline'}`}
              aria-pressed={entry.slug === service.slug}
              onClick={() =>
                setParams({ service: entry.slug }, { replace: true })
              }
            >
              {entry.title}
            </button>
          ))}
        </div>
      )}

      <form className="flex flex-col gap-4" onSubmit={submit}>
        {/* A new service has its own choices. */}
        {design && (
          <input type="hidden" name="jobType" value={design.jobType} />
        )}
        {design && <input type="hidden" name="unit" value="FEET" />}
        {design &&
          ['length', 'width', 'qty'].map((key) => (
            <input
              key={key}
              type="hidden"
              name={key === 'qty' ? 'quantity' : key}
              value={params.get(key) ?? ''}
            />
          ))}

        <fieldset
          className="m-0 border-0 p-0"
          key={service.slug}
          disabled={Boolean(design)}
          hidden={Boolean(design)}
        >
          <section className="card">
            <h2>1. The work</h2>
            <div className="grid-form">
              <label>
                Type of work
                <select name="workType">
                  {service.workTypes.map((work) => (
                    <option key={work.name}>{work.name}</option>
                  ))}
                </select>
              </label>
              <label>
                New or repair
                <select name="jobType">
                  <option value="NEW">New work</option>
                  <option value="REPAIR">Repair</option>
                </select>
              </label>
              <label>
                Material you prefer
                <select name="material">
                  {service.materials.map((material) => (
                    <option key={material}>{material}</option>
                  ))}
                </select>
              </label>
              <Field label="Design you have in mind" name="design" />
              {service.slug === 'wood' && (
                <Field label="Colour or finish" name="finish" />
              )}
            </div>
          </section>
        </fieldset>

        <fieldset
          className="m-0 border-0 p-0"
          disabled={Boolean(design)}
          hidden={Boolean(design)}
        >
          <section className="card">
            <h2>2. Sizes</h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {service.sizes.map((size) => (
                <Field
                  key={size}
                  label={SIZE_NAMES[size]}
                  name={size}
                  type="number"
                  inputMode="decimal"
                  min="0.1"
                  step="any"
                />
              ))}
              <label>
                Measured in
                <select name="unit">
                  {Object.entries(UNIT_NAMES).map(([key, name]) => (
                    <option key={key} value={key}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
              {service.slug === 'wood' && (
                <Field
                  label="Quantity"
                  name="quantity"
                  type="number"
                  min="1"
                  defaultValue="1"
                />
              )}
            </div>
          </section>
        </fieldset>

        <section className="card">
          <h2>{design ? '1' : '3'}. Photos</h2>
          <PhotoPicker
            label="Site photos"
            hint="The place where the work is needed"
            photos={site}
            onChange={setSite}
            room={room}
          />
          <PhotoPicker
            label="Reference photos"
            hint="A design you like"
            photos={reference}
            onChange={setReference}
            room={room}
          />
        </section>

        <section className="card">
          <h2>{design ? '2' : '4'}. You and the site</h2>
          <div className="grid-form">
            <Field label="Your name" name="name" autoComplete="name" required />
            <Field
              label="Mobile number"
              name="phone"
              type="tel"
              autoComplete="tel"
              pattern="(\+91)?[6-9][0-9]{9}"
              required
            />
            <Field label="Email (optional)" name="email" type="email" />
            <Field label="Village / street" name="street" required />
            <Field label="Town / city" name="city" required />
            <Field
              label="Pincode"
              name="pincode"
              inputMode="numeric"
              pattern="[1-9][0-9]{5}"
              required
            />
            <Field label="State" name="state" defaultValue="Andhra Pradesh" />
            <Field label="Preferred visit date" name="visit" type="date" />
          </div>
          <label>
            Anything else we should know
            <textarea name="description" maxLength="1800" />
          </label>
        </section>

        <ErrorNote text={error} />
        <button
          type="submit"
          className="btn btn-accent"
          disabled={Boolean(busy)}
        >
          {busy || 'Submit request'}
        </button>
      </form>

      {waiting && (
        <div
          className="fixed inset-0 z-30 grid place-items-center overflow-y-auto bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Confirm your mobile number"
        >
          <div className="w-full max-w-sm">
            <SignInForm
              title="Confirm your mobile number"
              onDone={() => {
                setWaiting(null)
                send(waiting)
              }}
            />
            <button
              type="button"
              className="btn btn-light btn-block mt-2"
              onClick={() => setWaiting(null)}
            >
              Back to the form
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
