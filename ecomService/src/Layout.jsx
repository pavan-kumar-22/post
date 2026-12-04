import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { whatsappLink } from '@shared/api.js'
import { BUSINESS, SERVICES } from '@shared/business.js'
import LanguageSwitch from '@shared/LanguageSwitch.jsx'

const LINKS = [
  ['/', 'Home'],
  ['/services', 'Services'],
  ['/about', 'About us'],
  ['/requests', 'My requests'],
  ['/contact', 'Contact'],
]

const linkClass = ({ isActive }) =>
  `rounded-control px-3 py-2 text-sm font-medium no-underline ${
    isActive ? 'bg-brand-50 text-brand-700' : 'text-ink hover:bg-brand-50'
  }`

export default function Layout() {
  const [open, setOpen] = useState(false)
  const { pathname } = useLocation()

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-20 border-b border-line bg-surface/95 backdrop-blur">
        <div className="container-page flex h-16 items-center justify-between gap-3">
          <Link to="/" className="flex items-center gap-2 no-underline">
            <span className="grid size-9 shrink-0 place-items-center rounded-control bg-brand-600 font-bold text-white">
              {BUSINESS.name[0]}
            </span>
            <strong className="text-sm text-ink sm:text-base">
              {BUSINESS.name}
            </strong>
          </Link>
          <nav className="hidden items-center gap-1 lg:flex" aria-label="Main">
            {LINKS.map(([to, label]) => (
              <NavLink key={to} to={to} end={to === '/'} className={linkClass}>
                {label}
              </NavLink>
            ))}
            <Link to="/request" className="btn btn-accent ml-2">
              Request quotation
            </Link>
            <LanguageSwitch />
          </nav>
          <div className="flex gap-2 lg:hidden">
            <LanguageSwitch />
            <button
              type="button"
              className="btn btn-outline lg:hidden"
              aria-expanded={open}
              aria-controls="mobile-menu"
              onClick={() => setOpen(!open)}
            >
              {open ? 'Close' : 'Menu'}
            </button>
          </div>
        </div>
        {open && (
          <nav
            id="mobile-menu"
            className="container-page flex flex-col gap-1 pb-3 lg:hidden"
            aria-label="Main"
            onClick={() => setOpen(false)}
          >
            {LINKS.map(([to, label]) => (
              <NavLink key={to} to={to} end={to === '/'} className={linkClass}>
                {label}
              </NavLink>
            ))}
            <Link to="/request" className="btn btn-accent">
              Request quotation
            </Link>
          </nav>
        )}
      </header>

      <main className="flex-1">
        <Outlet />
      </main>

      <footer className="mt-12 bg-brand-900 text-brand-100">
        <div className="container-page grid gap-6 py-8 text-sm sm:grid-cols-3">
          <div>
            <strong className="text-base text-white">{BUSINESS.name}</strong>
            <p>{BUSINESS.subheading}</p>
          </div>
          <div className="flex flex-col gap-1">
            <strong className="text-white">Services</strong>
            {SERVICES.map((service) => (
              <Link
                key={service.slug}
                to={`/services/${service.slug}`}
                className="text-brand-100"
              >
                {service.title}
              </Link>
            ))}
          </div>
          <div className="flex flex-col gap-1">
            <strong className="text-white">Contact</strong>
            {BUSINESS.phone && (
              <a href={`tel:+91${BUSINESS.phone}`} className="text-brand-100">
                {BUSINESS.phone}
              </a>
            )}
            {BUSINESS.email && (
              <a href={`mailto:${BUSINESS.email}`} className="text-brand-100">
                {BUSINESS.email}
              </a>
            )}
            {BUSINESS.address && <span>{BUSINESS.address}</span>}
            <Link to="/contact" className="text-brand-100">
              Get in touch
            </Link>
          </div>
        </div>
      </footer>

      {BUSINESS.whatsapp && (
        <a
          href={whatsappLink(BUSINESS.whatsapp, 'Hello, I need a quotation.')}
          target="_blank"
          rel="noreferrer"
          className="btn btn-primary fixed right-4 bottom-4 z-10 rounded-full shadow-card"
        >
          WhatsApp
        </a>
      )}
    </div>
  )
}
