import { useState } from 'react'
import { call, getToken, rupees, setToken, STATUS, useData } from './shared.js'

/** A button that runs one request and shows its error. */
export function Action({ run, children }) {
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
    <>
      <button type="button" onClick={click} disabled={busy}>
        {busy ? 'Please wait…' : children}
      </button>
      <Problem text={error} />
    </>
  )
}

/** A form that hands its values to `run`, then clears itself. */
export function Form({ button, run, children }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)

  async function submit(event) {
    event.preventDefault()
    const form = event.currentTarget
    const values = Object.fromEntries(new FormData(form))
    setBusy(true)
    setError('')
    setDone(false)
    try {
      await run(values)
      form.reset()
      setDone(true)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="card wide" onSubmit={submit}>
      {children}
      <Problem text={error} />
      {done && <p role="status">Saved</p>}
      <button type="submit" disabled={busy}>
        {busy ? 'Please wait…' : button}
      </button>
    </form>
  )
}

export function Field({ label, name, ...props }) {
  return (
    <label>
      {label}
      <input name={name} required {...props} />
    </label>
  )
}

export function Problem({ text }) {
  return text ? (
    <p className="error" role="alert">
      {text}
    </p>
  ) : null
}

/** Priced lines of an estimate or quote. Costs show only when sent. */
export function PriceList({ quote }) {
  return (
    <div>
      {quote.lines.map((line, index) => (
        <p className="price" key={index}>
          <span>
            {line.description}
            <br />
            {line.lengthFt &&
              `${line.lengthFt} ft${line.widthFt ? ` × ${line.widthFt} ft` : ''} × ${line.qty} · `}
            {line.units} × {rupees(line.ratePaise)}
            {line.costPaise !== undefined && (
              <small> · our cost {rupees(line.costPaise)}</small>
            )}
            {line.customerSupplies && (
              <small>
                <br />
                You bring:{' '}
                {line.customerSupplies
                  .map((m) => `${m.name} ${m.qty} ${m.unit}`)
                  .join(', ')}
              </small>
            )}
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
      <p className="price">
        <strong>Total</strong>
        <strong>{rupees(quote.totalPaise)}</strong>
      </p>
    </div>
  )
}

export function JobList({ path, base, empty }) {
  const { data, error } = useData(path)
  return (
    <>
      <Problem text={error} />
      {data?.length === 0 && <p>{empty}</p>}
      {data?.map((job) => (
        <a className="price" href={`${base}/${job.id}`} key={job.id}>
          <span>
            <strong>
              {job.category} · {job.address.name}, {job.address.city}
            </strong>
            <br />
            {job.description}
          </span>
          <span>{STATUS[job.status] ?? job.status}</span>
        </a>
      ))}
    </>
  )
}

function SignInForm({ onDone }) {
  const [pending, setPending] = useState(null)

  if (!pending) {
    return (
      <Form
        button="Send code"
        run={async (values) => setPending(await call('/auth/otp', values))}
      >
        <h2>Sign in</h2>
        <Field
          label="Mobile number"
          name="phone"
          type="tel"
          pattern="(\+91)?[6-9][0-9]{9}"
        />
      </Form>
    )
  }
  return (
    <Form
      button="Sign in"
      run={async (values) => {
        const { token } = await call('/auth/login', {
          ...values,
          sessionId: pending.sessionId,
        })
        setToken(token)
        onDone()
      }}
    >
      <h2>Enter the code</h2>
      {pending.testOtp && <p>Test mode code: {pending.testOtp}</p>}
      <Field label="Code" name="otp" inputMode="numeric" />
      <Field label="Your name" name="name" required={false} />
    </Form>
  )
}

function Account({ role, children, onSignOut }) {
  const { data: user, error } = useData('/auth/me')

  if (error) {
    return (
      <>
        <Problem text={error} />
        <Action run={onSignOut}>Sign in again</Action>
      </>
    )
  }
  if (!user) return <p>Loading…</p>
  return (
    <>
      <p>
        {user.name || user.phone}{' '}
        <button type="button" className="link" onClick={onSignOut}>
          Sign out
        </button>
      </p>
      {role && !user.roles.includes(role) ? (
        <p>This page is only for {role.replace('_', ' ').toLowerCase()}.</p>
      ) : (
        children
      )}
    </>
  )
}

/** Shows `children` only to a signed-in user with `role`, if given. */
export function SignedIn({ role, children }) {
  const [token, setCurrent] = useState(getToken)

  if (!token) return <SignInForm onDone={() => setCurrent(getToken())} />

  async function signOut() {
    await call('/auth/logout', undefined, 'POST').catch(() => {})
    setToken(null)
    setCurrent(null)
  }

  return (
    <Account key={token} role={role} onSignOut={signOut}>
      {children}
    </Account>
  )
}
