import { tr } from '@shared/i18n/translate.js'
import { load } from '@cashfreepayments/cashfree-js'
import { useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import {
  call,
  dayTime,
  download,
  pdfFile,
  rupees,
  useData,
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
  SignedIn,
  StatusBadge,
  SubmitForm,
  Updates,
  WorkOrderCard,
} from '@shared/ui.jsx'

async function payOnline(id) {
  const payment = await call(`/enquiries/${id}/pay`, { method: 'POST' })
  const cashfree = await load({ mode: payment.mode })
  if (!cashfree) throw new Error('Could not load the payment page')
  const result = await cashfree.checkout({
    paymentSessionId: payment.paymentSessionId,
    redirectTarget: '_self',
  })
  if (result?.error) throw new Error(result.error.message)
}

/** The amount the customer should pay now, if any. */
function amountDue(job) {
  const stage = job.milestones.find((entry) => entry.status === 'DUE')
  if (job.status === 'APPROVED') return job.signedAt ? stage?.amountPaise : 0
  if (['ADVANCE_PAID', 'IN_PROGRESS', 'WORK_DONE'].includes(job.status)) {
    return stage?.amountPaise
  }
  if (job.status !== 'COMPLETED') return 0
  const paid = job.payments
    .filter((payment) => payment.status === 'PAID')
    .reduce((sum, payment) => sum + payment.amountPaise, 0)
  return job.totalPaise - paid
}

/** Accepting the quotation with a code sent to the customer's phone. */
function Sign({ id, reload }) {
  const [pending, setPending] = useState(null)
  if (!pending) {
    return (
      <ActionButton
        run={async () =>
          setPending(
            await call(`/enquiries/${id}/contract/otp`, { method: 'POST' }),
          )
        }
      >
        Accept terms and sign
      </ActionButton>
    )
  }
  return (
    <SubmitForm
      button="Confirm and sign"
      run={async ({ otp }) => {
        await call(`/enquiries/${id}/contract/sign`, {
          body: { sessionId: pending.sessionId, otp },
        })
        reload()
      }}
    >
      {pending.testOtp && (
        <p className="note">Test mode code: {pending.testOtp}</p>
      )}
      <Field label="Code" name="otp" inputMode="numeric" required />
      <label className="flex-row items-start gap-2 font-normal">
        <input type="checkbox" required />I accept this quotation, its amount
        and its terms.
      </label>
    </SubmitForm>
  )
}

function PdfButton({ id, kind, name, children }) {
  return (
    <ActionButton
      tone="outline"
      run={async () =>
        download(await pdfFile(`/pdf/enquiries/${id}/${kind}`, name))
      }
    >
      {children}
    </ActionButton>
  )
}

function Request({ id }) {
  const { data: job, error, reload } = useData(`/enquiries/${id}`)
  const [params] = useSearchParams()
  if (!job) return <Loading error={error} />

  const due = amountDue(job)
  const act = (path, body) => async () => {
    await call(`/enquiries/${id}/${path}`, { method: 'POST', body })
    reload()
  }

  return (
    <>
      <PageTitle title={job.requestNo} text={job.details?.workType}>
        <StatusBadge status={job.status} />
      </PageTitle>
      <div className="mb-4">
        <ProgressSteps status={job.status} />
      </div>
      {params.get('order_id') && (
        <p className="note mb-4">
          We are checking your payment. Press Refresh if it is not shown yet.
        </p>
      )}

      <div className="grid items-start gap-4 lg:grid-cols-5">
        <div className="flex flex-col gap-4 lg:col-span-3">
          {job.quote && (
            <section className="card">
              <h2>{tr('Quotation (version {0})', job.quoteVersion)}</h2>
              <QuoteLines quote={job.quote} />
              <PdfButton id={id} kind="quote" name={job.requestNo}>
                Download quotation PDF
              </PdfButton>
              {job.status === 'QUOTED' && (
                <div className="flex flex-wrap gap-2">
                  <ActionButton run={act('approve')}>
                    Approve quotation
                  </ActionButton>
                  <ActionButton tone="outline" run={act('reject')}>
                    Ask for changes
                  </ActionButton>
                </div>
              )}
              {job.status === 'APPROVED' && !job.signedAt && (
                <Sign id={id} reload={reload} />
              )}
              {job.signedAt && (
                <PdfButton
                  id={id}
                  kind="contract"
                  name={`contract-${job.requestNo}`}
                >
                  Download signed contract
                </PdfButton>
              )}
            </section>
          )}

          {!job.quote && job.estimate && (
            <section className="card">
              <h2>Your estimate</h2>
              <QuoteLines quote={job.estimate} />
              <p className="note m-0">
                The quotation follows after we check your site and sizes.
              </p>
            </section>
          )}

          {job.changeOrders
            .filter((change) => change.status === 'PENDING')
            .map((change) => (
              <section className="card border-accent-400" key={change.id}>
                <h2>Extra work needs your approval</h2>
                <p className="m-0">{change.description}</p>
                <strong>{rupees(change.amountDeltaPaise)}</strong>
                <div className="flex flex-wrap gap-2">
                  <ActionButton
                    run={act(`change-orders/${change.id}/decide`, {
                      approve: true,
                    })}
                  >
                    Approve
                  </ActionButton>
                  <ActionButton
                    tone="outline"
                    run={act(`change-orders/${change.id}/decide`, {
                      approve: false,
                    })}
                  >
                    Decline
                  </ActionButton>
                </div>
              </section>
            ))}

          {job.updates.length > 0 && (
            <section className="card">
              <h2>Work progress</h2>
              <Updates updates={job.updates} />
            </section>
          )}

          <section className="card">
            <h2>Your requirement</h2>
            <RequestDetails request={job} />
            <Photos photos={job.photos} />
          </section>
        </div>

        <aside className="flex flex-col gap-4 lg:col-span-2">
          {job.visitAt && job.status === 'ASSIGNED' && (
            <p className="note m-0">
              Site visit: <strong>{dayTime(job.visitAt)}</strong>
            </p>
          )}
          {job.workOrderNo && (
            <section className="card">
              <h2>Work order</h2>
              <WorkOrderCard job={job} />
            </section>
          )}
          {(job.milestones.length > 0 || job.payments.length > 0) && (
            <section className="card">
              <h2>Payments</h2>
              <Payments job={job} />
              {due > 0 && (
                <>
                  <ActionButton block run={() => payOnline(id)}>
                    {tr('Pay {0} online', rupees(due))}
                  </ActionButton>
                  <p className="m-0 text-sm text-muted">
                    You can also pay our team by cash, UPI or bank transfer. It
                    shows here once we record it.
                  </p>
                </>
              )}
            </section>
          )}
          <button type="button" className="btn btn-outline" onClick={reload}>
            Refresh
          </button>
          <Link to="/requests">← All my requests</Link>
        </aside>
      </div>
    </>
  )
}

export default function RequestDetail() {
  const { id } = useParams()
  return (
    <div className="container-page py-8">
      <SignedIn>
        <Request id={id} />
      </SignedIn>
    </div>
  )
}
