import { Link } from 'react-router-dom'
import { day, rupees, useData } from '@shared/api.js'
import { CATEGORY_NAMES } from '@shared/status.js'
import {
  Empty,
  Loading,
  PageTitle,
  SignedIn,
  StatusBadge,
} from '@shared/ui.jsx'

function List({ signOut }) {
  const { data, error } = useData('/enquiries')
  if (!data) return <Loading error={error} />

  return (
    <>
      {data.length === 0 && (
        <Empty>
          <p>You have not sent a request yet.</p>
          <Link to="/request" className="btn btn-primary">
            Send your requirement
          </Link>
        </Empty>
      )}
      <div className="grid-cards">
        {data.map((item) => (
          <Link
            key={item.id}
            to={`/requests/${item.id}`}
            className="card text-ink no-underline hover:border-brand-500"
          >
            <div className="flex items-center justify-between gap-2">
              <strong>{item.requestNo}</strong>
              <StatusBadge status={item.status} />
            </div>
            <span className="text-sm text-muted">
              {CATEGORY_NAMES[item.category]} · {day(item.createdAt)}
            </span>
            <span className="line-clamp-2 text-sm">{item.description}</span>
            {item.status !== 'QUOTE_DRAFT' && item.totalPaise && (
              <strong>{rupees(item.totalPaise)}</strong>
            )}
          </Link>
        ))}
      </div>
      <button type="button" className="btn btn-outline mt-5" onClick={signOut}>
        Sign out
      </button>
    </>
  )
}

export default function MyRequests() {
  return (
    <div className="container-page py-8">
      <PageTitle
        title="My requests"
        text="Quotations, payments and work progress."
      />
      <SignedIn>{({ signOut }) => <List signOut={signOut} />}</SignedIn>
    </div>
  )
}
