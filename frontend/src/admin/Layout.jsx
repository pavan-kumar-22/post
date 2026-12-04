import { NavLink, Outlet } from 'react-router-dom'
import { BUSINESS } from '@shared/business.js'
import LanguageSwitch from '@shared/LanguageSwitch.jsx'

const LINKS = [
  ['/', 'Dashboard'],
  ['/requests', 'Requests'],
  ['/services', 'Designs & prices'],
  ['/materials', 'Materials'],
  ['/reports', 'Reports'],
  ['/team', 'Team'],
  ['/settings', 'Settings'],
]

/** A side menu on laptops; a scrolling top menu on phones and tablets. */
export default function Layout({ user, signOut }) {
  return (
    <div className="min-h-screen lg:flex">
      <aside className="sticky top-0 z-20 bg-brand-900 text-white lg:flex lg:h-screen lg:w-60 lg:shrink-0 lg:flex-col">
        <div className="flex items-center justify-between gap-3 px-4 py-3 lg:block lg:py-5">
          <div>
            <strong className="block">{BUSINESS.name}</strong>
            <small className="text-brand-200">{user.name || user.phone}</small>
          </div>
          <div className="flex gap-2 lg:hidden">
            <LanguageSwitch className="btn btn-light" />
            <button type="button" className="btn btn-light" onClick={signOut}>
              Sign out
            </button>
          </div>
        </div>
        <nav
          className="flex gap-1 overflow-x-auto px-2 pb-2 lg:flex-1 lg:flex-col"
          aria-label="Admin"
        >
          {LINKS.map(([to, label]) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className={({ isActive }) =>
                `rounded-control px-3 py-2.5 text-sm font-medium whitespace-nowrap no-underline ${
                  isActive
                    ? 'bg-surface text-brand-900'
                    : 'text-brand-100 hover:bg-brand-700'
                }`
              }
            >
              {label}
            </NavLink>
          ))}
        </nav>
        <div className="m-3 flex flex-col gap-2 max-lg:hidden">
          <LanguageSwitch className="btn btn-light" />
          <button type="button" className="btn btn-light" onClick={signOut}>
            Sign out
          </button>
        </div>
      </aside>
      <main className="min-w-0 flex-1 p-4 sm:p-6 lg:p-8">
        <div className="mx-auto max-w-5xl">
          <Outlet />
        </div>
      </main>
    </div>
  )
}
