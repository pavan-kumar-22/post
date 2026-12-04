import { Link } from 'react-router-dom'
import { whatsappLink } from '@shared/api.js'
import { BUSINESS, WHY_US } from '@shared/business.js'
import { Empty, Info, PageTitle } from '@shared/ui.jsx'

export function About() {
  return (
    <div className="container-page py-8">
      <PageTitle title="About us" text={BUSINESS.subheading} />
      <section className="card">
        <p className="m-0">
          {BUSINESS.name} takes up customized fencing, rekulu (roofing sheet)
          and wood work on a contract basis: from your requirement and our site
          visit to the quotation, the work and the handover.
        </p>
      </section>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        {WHY_US.map(([title, text]) => (
          <section key={title} className="card">
            <h3>{title}</h3>
            <p className="m-0 text-sm text-muted">{text}</p>
          </section>
        ))}
      </div>
    </div>
  )
}

export function Contact() {
  const { phone, whatsapp, email, address, hours } = BUSINESS
  return (
    <div className="container-page py-8">
      <PageTitle title="Contact and support" />
      <section className="card">
        <Info
          rows={[
            ['Phone', phone && <a href={`tel:+91${phone}`}>{phone}</a>],
            ['Email', email && <a href={`mailto:${email}`}>{email}</a>],
            ['Address', address],
            ['Working hours', hours],
          ]}
        />
        <div className="flex flex-wrap gap-2">
          {whatsapp && (
            <a
              className="btn btn-primary"
              href={whatsappLink(whatsapp)}
              target="_blank"
              rel="noreferrer"
            >
              Chat on WhatsApp
            </a>
          )}
          <Link to="/request" className="btn btn-accent">
            Send your requirement
          </Link>
        </div>
      </section>
    </div>
  )
}

export function NotFound() {
  return (
    <div className="container-page py-12">
      <Empty>
        <p>This page does not exist.</p>
        <Link to="/" className="btn btn-primary">
          Go home
        </Link>
      </Empty>
    </div>
  )
}
