import { load } from '@cashfreepayments/cashfree-js'
import { useState } from 'react'
import { call, rupees, STATUS, useData } from './shared.js'
import {
  Action,
  Field,
  Form,
  JobList,
  PriceList,
  Problem,
  SignedIn,
} from './ui.jsx'

async function payNow(id) {
  const payment = await call(`/enquiries/${id}/pay`, undefined, 'POST')
  const cashfree = await load({ mode: payment.mode })
  if (!cashfree) throw new Error('Could not load Cashfree checkout')
  const result = await cashfree.checkout({
    paymentSessionId: payment.paymentSessionId,
    redirectTarget: '_self',
  })
  if (result?.error) throw new Error(result.error.message)
}

/** The customer signs the contract with a code sent to their phone. */
function SignContract({ id, reload }) {
  const [pending, setPending] = useState(null)

  if (!pending) {
    return (
      <Action
        run={async () =>
          setPending(
            await call(`/enquiries/${id}/contract/otp`, undefined, 'POST'),
          )
        }
      >
        Sign the contract
      </Action>
    )
  }
  return (
    <Form
      button="Confirm and sign"
      run={async ({ otp }) => {
        await call(`/enquiries/${id}/contract/sign`, {
          sessionId: pending.sessionId,
          otp,
        })
        reload()
      }}
    >
      <p>
        By entering the code you accept the quote and its terms.
        {pending.testOtp && ` Test mode code: ${pending.testOtp}`}
      </p>
      <Field label="Code" name="otp" inputMode="numeric" />
    </Form>
  )
}

export function Updates({ updates }) {
  return updates.map((update, index) => (
    <p className="price" key={index}>
      <span>{update.note}</span>
      <strong>{update.percent}%</strong>
    </p>
  ))
}

function Job({ id }) {
  const { data: job, error, reload } = useData(`/enquiries/${id}`)
  const decide = (answer) => async () => {
    await call(`/enquiries/${id}/${answer}`, undefined, 'POST')
    reload()
  }

  if (!job) return <Problem text={error} />
  return (
    <>
      <h2>{STATUS[job.status] ?? job.status}</h2>
      <p>{job.description}</p>
      {job.visitAt && (
        <p>Visit: {new Date(job.visitAt).toLocaleString('en-IN')}</p>
      )}
      {!job.quote && job.estimate && (
        <>
          <h2>Your estimate</h2>
          <PriceList quote={job.estimate} />
        </>
      )}
      {job.quote && (
        <>
          <h2>Quote</h2>
          <PriceList quote={job.quote} />
        </>
      )}
      {job.status === 'QUOTED' && (
        <>
          <Action run={decide('approve')}>Approve quote</Action>
          <Action run={decide('reject')}>Ask for changes</Action>
        </>
      )}
      {job.status === 'APPROVED' &&
        (job.signedAt ? (
          <Action run={() => payNow(id)}>Pay advance</Action>
        ) : (
          <SignContract id={id} reload={reload} />
        ))}
      {job.milestones?.some((stage) => stage.status === 'DUE') &&
        ['ADVANCE_PAID', 'IN_PROGRESS', 'WORK_DONE'].includes(job.status) && (
          <Action run={() => payNow(id)}>Pay next stage</Action>
        )}
      {job.status === 'COMPLETED' && (
        <Action run={() => payNow(id)}>Pay balance</Action>
      )}
      {job.payments.map((payment, index) => (
        <p className="price" key={index}>
          <span>{payment.purpose} payment</span>
          <span>
            {rupees(payment.amountPaise)} · {payment.status}
          </span>
        </p>
      ))}
      <Updates updates={job.updates} />
      <button type="button" onClick={reload}>
        Refresh
      </button>
    </>
  )
}

export default function CustomerJobs({ id }) {
  return (
    <div className="card wide">
      <h1>My jobs</h1>
      <SignedIn>
        {id ? (
          <Job id={id} />
        ) : (
          <JobList
            path="/enquiries"
            base="/services"
            empty="No requests yet. Start on the Services page."
          />
        )}
      </SignedIn>
    </div>
  )
}
