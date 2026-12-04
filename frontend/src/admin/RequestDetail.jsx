import { useState } from 'react'
import { tr } from '@shared/i18n/translate.js'
import { Link, useParams } from 'react-router-dom'
import {
  call,
  day,
  dayTime,
  download,
  pdfFile,
  rupees,
  toPaise,
  uploadPhoto,
  useData,
  whatsappLink,
} from '@shared/api.js'
import {
  ActionButton,
  Field,
  Loading,
  PageTitle,
  Payments,
  Photos,
  ProgressSteps,
  QuoteLines,
  RequestDetails,
  StatusBadge,
  SubmitForm,
  Updates,
} from '@shared/ui.jsx'
import WorkOrder from './WorkOrder.jsx'
import {
  Costing,
  ExpenseForm,
  MaterialList,
  QuoteBuilder,
} from '../platform/JobWork.jsx'

function Visit({ job, base, reload }) {
  const { data: staff } = useData('/admin/staff')
  if (!staff?.length) {
    return (
      <p className="m-0 text-sm text-muted">
        To plan a visit for someone, add them under <Link to="/team">Team</Link>
        . You can also record the measurements yourself below.
      </p>
    )
  }
  if (!['NEW', 'ASSIGNED'].includes(job.status)) return null
  return (
    <SubmitForm
      button="Plan site visit"
      run={async (v) => {
        await call(`${base}/assign`, {
          body: {
            staffId: v.staffId,
            visitAt: new Date(v.visitAt).toISOString(),
          },
        })
        reload()
      }}
    >
      <div className="grid-form">
        <label>
          Who visits
          <select name="staffId">
            {staff.map((person) => (
              <option key={person.id} value={person.id}>
                {person.name} ({person.phone})
              </option>
            ))}
          </select>
        </label>
        <Field
          label="Date and time"
          name="visitAt"
          type="datetime-local"
          required
        />
      </div>
    </SubmitForm>
  )
}

/** Sizes checked at the site. The customer's own sizes stay as they were. */
function Measure({ base, reload }) {
  const [items, setItems] = useState([])
  return (
    <details>
      <summary>Record verified measurements</summary>
      <SubmitForm
        className="py-2"
        button="Add this measurement"
        reset
        run={async (v) => {
          setItems([
            ...items,
            {
              name: v.name,
              lengthFt: Number(v.length),
              ...(v.width && { widthFt: Number(v.width) }),
              qty: Number(v.qty),
              note: v.note,
            },
          ])
        }}
      >
        <div className="grid-form">
          <Field label="Part (front wall, door…)" name="name" required />
          <Field
            label="Length (feet)"
            name="length"
            type="number"
            step="any"
            min="0.1"
            required
          />
          <Field
            label="Width or height (feet)"
            name="width"
            type="number"
            step="any"
            min="0.1"
          />
          <Field
            label="Quantity"
            name="qty"
            type="number"
            min="1"
            defaultValue="1"
            required
          />
        </div>
        <Field label="Site notes" name="note" />
      </SubmitForm>
      {items.map((item, index) => (
        <p className="price" key={index}>
          <span>{item.name}</span>
          <span>
            {item.lengthFt} ft{item.widthFt ? ` × ${item.widthFt} ft` : ''} ×{' '}
            {item.qty}
          </span>
        </p>
      ))}
      {items.length > 0 && (
        <ActionButton
          run={async () => {
            await call(`${base}/measurements`, { body: { items } })
            setItems([])
            reload()
          }}
        >
          Save measurements
        </ActionButton>
      )}
    </details>
  )
}

/**
 * Gives the quotation to WhatsApp. A phone can attach the PDF itself; on a
 * computer the PDF is downloaded and the chat opened, to attach by hand.
 */
function ShareQuote({ job, id, onShared }) {
  // The office says it was given out; delivery itself cannot be known.
  const shared = () =>
    call(`/admin/enquiries/${id}/quote-shared`, { method: 'POST' })
      .then(onShared)
      .catch(() => {})
  const text = `Dear ${job.address.name}, your quotation for request ${job.requestNo} is ${rupees(job.totalPaise)}.`
  const [file, setFile] = useState(null)

  if (!file) {
    return (
      <ActionButton
        tone="outline"
        run={async () =>
          setFile(
            await pdfFile(
              `/pdf/enquiries/${id}/quote`,
              `quotation-${job.requestNo}`,
            ),
          )
        }
      >
        Prepare PDF
      </ActionButton>
    )
  }
  const canShare = navigator.canShare?.({ files: [file] })
  return (
    <div className="flex flex-wrap gap-2">
      <button
        type="button"
        className="btn btn-outline"
        onClick={() => download(file)}
      >
        Download PDF
      </button>
      {canShare && (
        <button
          type="button"
          className="btn btn-primary"
          onClick={() =>
            navigator
              .share({ files: [file], text })
              .then(shared)
              .catch(() => {})
          }
        >
          Share PDF
        </button>
      )}
      <a
        className="btn btn-primary"
        href={whatsappLink(job.address.phone, `${text} The PDF is attached.`)}
        target="_blank"
        rel="noreferrer"
        onClick={() => {
          if (!canShare) download(file)
          shared()
        }}
      >
        Open WhatsApp chat
      </a>
    </div>
  )
}

/** The amount that can be received now, as the backend works it out. */
function amountDue(job) {
  const stage = job.milestones.find((entry) => entry.status === 'DUE')
  if (job.status === 'APPROVED') return job.signedAt ? stage?.amountPaise : 0
  if (['ADVANCE_PAID', 'IN_PROGRESS', 'WORK_DONE'].includes(job.status)) {
    return stage?.amountPaise
  }
  if (job.status !== 'COMPLETED') return 0
  return (
    job.totalPaise -
    job.payments
      .filter((payment) => payment.status === 'PAID')
      .reduce((sum, payment) => sum + payment.amountPaise, 0)
  )
}

function RecordPayment({ amount, base, reload }) {
  return (
    <SubmitForm
      button={tr('I have received {0}', rupees(amount))}
      run={async (v) => {
        await call(`${base}/payments`, {
          body: {
            method: v.method,
            reference: v.reference,
            amountPaise: amount,
          },
        })
        reload()
      }}
    >
      <div className="grid-form">
        <label>
          Received by
          <select name="method">
            <option value="CASH">Cash</option>
            <option value="UPI">UPI</option>
            <option value="BANK">Bank transfer</option>
            <option value="CHEQUE">Cheque</option>
          </select>
        </label>
        <Field label="Reference or receipt no." name="reference" required />
      </div>
      <label className="flex-row items-start gap-2 font-normal">
        <input type="checkbox" required />I checked that this money has arrived.
      </label>
    </SubmitForm>
  )
}

function Progress({ base, reload }) {
  return (
    <SubmitForm
      button="Post progress"
      reset
      run={async (v) => {
        const form = document.getElementById('progress-photos')
        const photoUrls = []
        for (const file of [...form.files].slice(0, 10)) {
          photoUrls.push(await uploadPhoto(file))
        }
        await call(`${base}/progress`, {
          body: { note: v.note, percent: Number(v.percent), photoUrls },
        })
        reload()
      }}
    >
      <div className="grid-form">
        <Field
          label="Work completed (%)"
          name="percent"
          type="number"
          min="0"
          max="100"
          required
        />
        <Field label="Note for the customer" name="note" required />
      </div>
      <label>
        Photos (before, during or after)
        <input id="progress-photos" type="file" accept="image/*" multiple />
      </label>
    </SubmitForm>
  )
}

export default function RequestDetail() {
  const { id } = useParams()
  const base = `/admin/enquiries/${id}`
  const job = useData(`/enquiries/${id}`)
  const costing = useData(`${base}/costing`)
  if (!job.data) return <Loading error={job.error} />

  const data = job.data
  const { status, address } = data
  const is = (...list) => list.includes(status)
  const due = amountDue(data)
  const reload = () => {
    job.reload()
    costing.reload()
  }
  const post = (path) => async () => {
    await call(`${base}/${path}`, { method: 'POST' })
    reload()
  }
  const map = [address.street, address.city, address.pincode].join(', ')

  return (
    <>
      <Link to="/requests">← All requests</Link>
      <PageTitle
        title={data.requestNo}
        text={tr('Received {0}', dayTime(data.createdAt))}
      >
        <StatusBadge status={status} />
      </PageTitle>
      <div className="mb-5">
        <ProgressSteps status={status} />
      </div>

      <div className="flex flex-col gap-4">
        <section className="card">
          <h2>{address.name}</h2>
          <p className="m-0 text-sm">
            {map}
            {address.state && `, ${address.state}`}
          </p>
          <div className="flex flex-wrap gap-2">
            <a className="btn btn-outline" href={`tel:${address.phone}`}>
              Call {address.phone}
            </a>
            <a
              className="btn btn-outline"
              href={whatsappLink(
                address.phone,
                `Hello ${address.name}, about your request ${data.requestNo}.`,
              )}
              target="_blank"
              rel="noreferrer"
            >
              WhatsApp
            </a>
            <a
              className="btn btn-outline"
              href={`https://www.google.com/maps?q=${encodeURIComponent(map)}`}
              target="_blank"
              rel="noreferrer"
            >
              Map
            </a>
          </div>
          <RequestDetails request={data} />
          <Photos photos={data.photos} />
        </section>

        {data.estimate && (
          <section className="card">
            <h2>Estimate the customer saw</h2>
            <QuoteLines quote={data.estimate} />
            {is('NEW', 'ASSIGNED', 'MEASURED', 'QUOTE_DRAFT') &&
              data.estimate.lines.every((line) => line.serviceItemId) && (
                <ActionButton
                  tone="outline"
                  run={async () => {
                    await call(`${base}/quote`, {
                      body: {
                        lines: data.estimate.lines.map((line) => ({
                          serviceItemId: line.serviceItemId,
                          lengthFt: line.lengthFt,
                          widthFt: line.widthFt,
                          qty: line.qty,
                          customerMaterials: line.customerMaterials,
                        })),
                      },
                    })
                    reload()
                  }}
                >
                  Make quotation from these sizes
                </ActionButton>
              )}
          </section>
        )}

        {is('NEW', 'ASSIGNED', 'MEASURED', 'QUOTE_DRAFT') && (
          <section className="card">
            <h2>Site inspection</h2>
            {data.visitAt && (
              <p className="note m-0">Visit planned: {dayTime(data.visitAt)}</p>
            )}
            <Visit job={data} base={base} reload={reload} />
            <Measure base={base} reload={reload} />
          </section>
        )}
        {data.measurements.length > 0 && (
          <section className="card">
            <h2>Verified measurements</h2>
            {data.measurements.map((m, index) => (
              <p className="price" key={index}>
                <span>
                  {m.name}
                  <small className="block text-muted">{m.note}</small>
                </span>
                <span>
                  {m.lengthFt} ft{m.widthFt ? ` × ${m.widthFt} ft` : ''} ×{' '}
                  {m.qty}
                </span>
              </p>
            ))}
          </section>
        )}

        {is('NEW', 'ASSIGNED', 'MEASURED', 'QUOTE_DRAFT', 'QUOTED') && (
          <section className="card">
            <h2>Estimation</h2>
            <QuoteBuilder path={`${base}/quote`} reload={reload} />
          </section>
        )}

        {data.quote && (
          <section className="card">
            <h2>{tr('Quotation (version {0})', data.quoteVersion)}</h2>
            <QuoteLines quote={data.quote} />
            <div className="flex flex-wrap items-start gap-2">
              {is('QUOTE_DRAFT') && (
                <ActionButton run={post('send-quote')}>
                  Send to customer account
                </ActionButton>
              )}
              <ShareQuote
                key={data.quoteVersion}
                job={data}
                id={id}
                onShared={reload}
              />
              {data.signedAt && (
                <ActionButton
                  tone="outline"
                  run={async () =>
                    download(
                      await pdfFile(
                        `/pdf/enquiries/${id}/contract`,
                        `contract-${data.requestNo}`,
                      ),
                    )
                  }
                >
                  Signed contract
                </ActionButton>
              )}
            </div>
            <p className="m-0 text-sm text-muted">
              {data.quotations[0]?.sharedAt
                ? tr(
                    'Shared on {0} (you marked it shared; delivery is not confirmed)',
                    dayTime(data.quotations[0].sharedAt),
                  )
                : 'Not shared yet'}
              {data.quotations[0]?.viewedAt &&
                ' ' +
                  tr(
                    '· Customer opened it {0}',
                    dayTime(data.quotations[0].viewedAt),
                  )}
            </p>
            {data.quotations.length > 1 && (
              <details>
                <summary>Earlier versions</summary>
                {data.quotations.map((version) => (
                  <p className="price" key={version.version}>
                    <span>
                      Version {version.version} · {day(version.createdAt)} ·{' '}
                      {version.status.toLowerCase()}
                    </span>
                    <strong>{rupees(version.totalPaise)}</strong>
                  </p>
                ))}
              </details>
            )}
          </section>
        )}

        {data.totalPaise > 0 && !is('QUOTE_DRAFT', 'QUOTED') && (
          <section className="card">
            <h2>Payments</h2>
            {status === 'APPROVED' && !data.signedAt && (
              <p className="note m-0">
                Waiting for the customer to sign. The 10% / 60% / 30% stages are
                set when they do.
              </p>
            )}
            <Payments job={data} />
            {due > 0 && (
              <RecordPayment
                key={due}
                amount={due}
                base={base}
                reload={reload}
              />
            )}
          </section>
        )}

        <WorkOrder job={data} base={base} reload={reload} />

        {is(
          'ADVANCE_PAID',
          'IN_PROGRESS',
          'WORK_DONE',
          'COMPLETED',
          'CLOSED',
        ) && (
          <section className="card">
            <h2>Work</h2>
            <Updates updates={data.updates} />
            {is('ADVANCE_PAID', 'IN_PROGRESS') && !data.onHold && (
              <Progress base={base} reload={reload} />
            )}
            {is('WORK_DONE') && (
              <ActionButton run={post('inspection')}>
                Final inspection passed
              </ActionButton>
            )}
          </section>
        )}

        {is('APPROVED', 'ADVANCE_PAID', 'IN_PROGRESS', 'WORK_DONE') && (
          <section className="card">
            <h2>Extra work</h2>
            {data.changeOrders.map((change) => (
              <p className="price" key={change.id}>
                <span>{change.description}</span>
                <span>
                  {rupees(change.amountDeltaPaise)} ·{' '}
                  {change.status.toLowerCase()}
                </span>
              </p>
            ))}
            <SubmitForm
              button="Ask the customer to approve"
              reset
              run={async (v) => {
                await call(`${base}/change-orders`, {
                  body: {
                    description: v.description,
                    amountDeltaPaise: toPaise(v.amount),
                  },
                })
                reload()
              }}
            >
              <div className="grid-form">
                <Field
                  label="What changes"
                  name="description"
                  minLength="3"
                  required
                />
                <Field
                  label="Amount (Rs, minus to reduce)"
                  name="amount"
                  type="number"
                  step="any"
                  required
                />
              </div>
            </SubmitForm>
          </section>
        )}

        {(data.materialList?.length > 0 || costing.data) && (
          <section className="card">
            <MaterialList items={data.materialList} />
            {costing.data && <Costing data={costing.data} />}
            <ExpenseForm path={`${base}/expenses`} reload={reload} />
          </section>
        )}
      </div>
    </>
  )
}
