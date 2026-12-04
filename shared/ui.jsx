import { useState } from 'react'
import {
  call,
  day,
  download,
  fileUrl,
  getToken,
  pdfFile,
  rupees,
  setToken,
  useData,
} from './api.js'
import { tr } from './i18n/translate.js'
import { PROGRESS_STEPS, STATUS, UNIT_NAMES, workOrderStage } from './status.js'

/** A button that runs one request, shows it is busy, and shows its error. */
export function ActionButton({ run, children, tone = 'primary', block }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function click() {
    setBusy(true)
    setError('')
    try {
      await run()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className={block ? 'w-full' : ''}>
      <button
        type="button"
        className={`btn btn-${tone} ${block ? 'btn-block' : ''}`}
        onClick={click}
        disabled={busy}
      >
        {busy ? 'Please wait…' : children}
      </button>
      <ErrorNote text={error} />
    </div>
  )
}

/** A form that hands its values to `run` and reports problems. */
export function SubmitForm({ run, button, children, className = '', reset }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(event) {
    event.preventDefault()
    const form = event.currentTarget
    setBusy(true)
    setError('')
    try {
      await run(Object.fromEntries(new FormData(form)))
      if (reset) form.reset()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className={`flex flex-col gap-3 ${className}`} onSubmit={submit}>
      {children}
      <ErrorNote text={error} />
      <button type="submit" className="btn btn-primary" disabled={busy}>
        {busy ? 'Please wait…' : button}
      </button>
    </form>
  )
}

export function Field({ label, name, hint, className = '', ...props }) {
  return (
    <label className={className}>
      {label}
      <input name={name} {...props} />
      {hint && <small className="font-normal text-muted">{hint}</small>}
    </label>
  )
}

export function ErrorNote({ text }) {
  return text ? (
    <p className="error mt-2" role="alert">
      {text}
    </p>
  ) : null
}

export function Loading({ error }) {
  return error ? (
    <ErrorNote text={error} />
  ) : (
    <p className="py-8 text-center text-muted" role="status">
      Loading…
    </p>
  )
}

export function Empty({ children }) {
  return (
    <div className="rounded-card border border-dashed border-line p-8 text-center text-muted">
      {children}
    </div>
  )
}

export function PageTitle({ title, text, children }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1>{title}</h1>
        {text && <p className="mt-1 text-muted">{text}</p>}
      </div>
      {children}
    </div>
  )
}

export function StatusBadge({ status }) {
  const info = STATUS[status] ?? { label: status, tone: 'new' }
  return <span className={`badge badge-${info.tone}`}>{info.label}</span>
}

/** The six big steps of a job, with the current one marked. */
export function ProgressSteps({ status }) {
  const current = STATUS[status]?.step ?? 0
  return (
    <ol className="m-0 flex list-none gap-1 p-0" aria-label="Progress">
      {PROGRESS_STEPS.map((name, index) => (
        <li key={name} className="flex-1">
          <div
            className={`h-1.5 rounded-full ${index <= current ? 'bg-brand-600' : 'bg-line'}`}
          />
          <span
            className={`mt-1 block text-[0.65rem] sm:text-xs ${index === current ? 'font-semibold text-brand-700' : 'text-muted'}`}
            aria-current={index === current ? 'step' : undefined}
          >
            {name}
          </span>
        </li>
      ))}
    </ol>
  )
}

export function Info({ rows }) {
  return (
    <dl className="m-0 grid grid-cols-1 gap-x-6 sm:grid-cols-2">
      {rows
        .filter(([, value]) => value !== undefined && value !== '')
        .map(([label, value]) => (
          <div className="border-b border-line py-2" key={label}>
            <dt className="text-xs text-muted">{label}</dt>
            <dd className="m-0 text-sm font-medium break-words">{value}</dd>
          </div>
        ))}
    </dl>
  )
}

/** What the customer sent: choices, sizes and words. */
export function RequestDetails({ request }) {
  const d = request.details ?? {}
  const unit = UNIT_NAMES[d.unit] ?? ''
  const size = (value) => (value ? `${value} ${unit}` : '')
  return (
    <Info
      rows={[
        ['Work', d.workType],
        ['Kind', d.jobType === 'REPAIR' ? 'Repair' : d.jobType && 'New work'],
        ['Length', size(d.length)],
        ['Width', size(d.width)],
        ['Height', size(d.height)],
        ['Quantity', d.quantity],
        ['Material', d.material],
        ['Design', d.design],
        ['Colour / finish', d.finish],
        ['Preferred visit', day(d.preferredVisitAt)],
        ['Email', d.email],
        ['Requirements', request.description],
      ]}
    />
  )
}

export function Photos({ photos }) {
  if (!photos?.length) return null
  return (
    <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
      {photos.map((photo) => (
        <a
          key={photo.url}
          href={fileUrl(photo.url)}
          target="_blank"
          rel="noreferrer"
        >
          <img
            src={fileUrl(photo.url)}
            alt={photo.kind === 'REFERENCE' ? 'Reference' : 'Site'}
            className="aspect-square w-full rounded-control border border-line object-cover"
          />
        </a>
      ))}
    </div>
  )
}

/** The confirmed job: number, stage, dates, supervisor, team and any hold. */
export function WorkOrderCard({ job }) {
  if (!job.workOrderNo) {
    return <p className="m-0 text-sm text-muted">No work order yet.</p>
  }
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <strong>{job.workOrderNo}</strong>
        <span className={`badge ${job.onHold ? 'badge-wait' : 'badge-good'}`}>
          {workOrderStage(job)}
        </span>
      </div>
      {job.onHold && <p className="error m-0">On hold: {job.holdReason}</p>}
      <Info
        rows={[
          ['Start date', day(job.startOn)],
          ['Expected completion', day(job.expectedOn)],
          ['Supervisor', job.supervisorName],
          ['Team', job.crew?.join(', ')],
        ]}
      />
    </>
  )
}

/** A design's photo, or a plain tile when it has none. */
export function DesignPhoto({ url, name, className = 'aspect-4/3' }) {
  return url ? (
    <img
      src={fileUrl(url)}
      alt={name}
      loading="lazy"
      className={`w-full object-cover ${className}`}
    />
  ) : (
    <div
      className={`grid w-full place-items-center bg-brand-50 text-sm text-muted ${className}`}
    >
      No photo yet
    </div>
  )
}

export function QuoteLines({ quote }) {
  return (
    <div>
      {quote.lines.map((line, index) => (
        <p className="price" key={index}>
          <span>
            {line.description}
            <small className="block text-muted">
              {line.lengthFt &&
                `${line.lengthFt} ft${line.widthFt ? ` × ${line.widthFt} ft` : ''} × ${line.qty} · `}
              {line.units} × {rupees(line.ratePaise)}
              {line.customerSupplies &&
                ` · ${tr('you bring {0}', line.customerSupplies.map((m) => `${m.name} ${m.qty} ${m.unit}`).join(', '))}`}
            </small>
          </span>
          <strong>{rupees(line.amountPaise)}</strong>
        </p>
      ))}
      {quote.gstPaise > 0 && (
        <p className="price">
          <span>GST</span>
          <strong>{rupees(quote.gstPaise)}</strong>
        </p>
      )}
      <p className="price text-base">
        <strong>Total</strong>
        <strong>{rupees(quote.totalPaise)}</strong>
      </p>
    </div>
  )
}

/** The payment stages and the money received. */
export function Payments({ job }) {
  const receipt = (payment) => (
    <ActionButton
      tone="outline"
      run={async () =>
        download(
          await pdfFile(
            `/pdf/enquiries/${job.id}/payments/${payment.id}`,
            `receipt-${job.requestNo}`,
          ),
        )
      }
    >
      Receipt
    </ActionButton>
  )
  const received = job.payments.filter((p) => p.status === 'PAID')
  return (
    <>
      {job.milestones.map((stage) => (
        <p className="price" key={stage.id}>
          <span>
            {stage.title} ({stage.percent}%)
          </span>
          <span className="flex items-center gap-2">
            {rupees(stage.amountPaise)}
            <span
              className={`badge badge-${stage.status === 'PAID' ? 'good' : stage.status === 'DUE' ? 'wait' : 'done'}`}
            >
              {stage.status === 'PAID'
                ? 'Paid'
                : stage.status === 'DUE'
                  ? 'Due'
                  : 'Later'}
            </span>
          </span>
        </p>
      ))}
      {received.length > 0 && <h3 className="mt-3">Received</h3>}
      {received.map((payment) => (
        <div className="price" key={payment.createdAt}>
          <span>
            {day(payment.createdAt)}
            <small className="block text-muted">
              {payment.method}
              {payment.reference && ` · ${payment.reference}`}
            </small>
          </span>
          <span className="flex items-center gap-2">
            <strong>{rupees(payment.amountPaise)}</strong>
            {receipt(payment)}
          </span>
        </div>
      ))}
    </>
  )
}

export function Updates({ updates }) {
  return updates.map((update, index) => (
    <div className="stop" key={index}>
      <p className="m-0 flex justify-between gap-3 text-sm">
        <span>
          {update.note}
          <small className="block text-muted">{day(update.at)}</small>
        </span>
        <strong>{update.percent}%</strong>
      </p>
      <Photos
        photos={update.photoUrls?.map((url) => ({ url, kind: 'SITE' }))}
      />
    </div>
  ))
}

/** Sign-in by mobile number and one-time code. */
export function SignInForm({ onDone, title = 'Sign in' }) {
  const [pending, setPending] = useState(null)

  return (
    <div className="card mx-auto w-full max-w-sm">
      <h2>{pending ? 'Enter the code' : title}</h2>
      {!pending ? (
        <SubmitForm
          key="phone"
          button="Send code"
          run={async ({ phone }) =>
            setPending(await call('/auth/otp', { body: { phone } }))
          }
        >
          <Field
            label="Mobile number"
            name="phone"
            type="tel"
            inputMode="numeric"
            autoComplete="tel"
            pattern="(\+91)?[6-9][0-9]{9}"
            required
          />
        </SubmitForm>
      ) : (
        <SubmitForm
          key="code"
          button="Sign in"
          run={async ({ otp, name }) => {
            const { token } = await call('/auth/login', {
              body: { otp, name, sessionId: pending.sessionId },
            })
            setToken(token)
            onDone()
          }}
        >
          {pending.testOtp && (
            <p className="note">Test mode code: {pending.testOtp}</p>
          )}
          <Field
            label="Code"
            name="otp"
            inputMode="numeric"
            autoComplete="one-time-code"
            required
          />
          <Field label="Your name (first time)" name="name" />
          <button
            type="button"
            className="btn btn-outline"
            onClick={() => setPending(null)}
          >
            Change number
          </button>
        </SubmitForm>
      )}
    </div>
  )
}

function Account({ role, children, onSignOut }) {
  const { data: user, error } = useData('/auth/me')
  if (error) {
    return (
      <Empty>
        <p>{error}</p>
        <button type="button" className="btn btn-primary" onClick={onSignOut}>
          Sign in again
        </button>
      </Empty>
    )
  }
  if (!user) return <Loading />
  if (role && !user.roles.includes(role)) {
    return (
      <Empty>
        <p>
          You signed in as <strong>{user.phone}</strong>, which is not the{' '}
          {role.toLowerCase()} number.
        </p>
        <p className="text-sm">
          The admin number is ADMIN_PHONE in backend/.env. After changing it,
          restart the backend, sign out and sign in again.
        </p>
        <button type="button" className="btn btn-outline" onClick={onSignOut}>
          Sign out
        </button>
      </Empty>
    )
  }
  return typeof children === 'function'
    ? children({ user, signOut: onSignOut })
    : children
}

/** Shows `children` only to a signed-in user with `role`, if one is given. */
export function SignedIn({ role, title, children }) {
  const [token, setCurrent] = useState(getToken)

  if (!token) {
    return <SignInForm title={title} onDone={() => setCurrent(getToken())} />
  }
  async function signOut() {
    await call('/auth/logout', { method: 'POST' }).catch(() => {})
    setToken(null)
    setCurrent(null)
  }
  return (
    <Account key={token} role={role} onSignOut={signOut}>
      {children}
    </Account>
  )
}
