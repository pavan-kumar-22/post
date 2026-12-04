import { Link } from 'react-router-dom'
import { day, rupees } from '@shared/api.js'
import { CATEGORY_NAMES } from '@shared/status.js'
import { Empty, StatusBadge } from '@shared/ui.jsx'

export default function RequestRows({ requests, empty }) {
  if (!requests.length) return <Empty>{empty}</Empty>
  return (
    <ul className="m-0 flex list-none flex-col gap-2 p-0">
      {requests.map((item) => (
        <li key={item.id}>
          <Link
            to={`/requests/${item.id}`}
            className="card gap-1 text-ink no-underline hover:border-brand-500 sm:flex-row sm:items-center sm:justify-between sm:p-4"
          >
            <span className="min-w-0">
              <strong className="block">
                {item.requestNo} · {item.address.name}
              </strong>
              <small className="block text-muted">
                {CATEGORY_NAMES[item.category]} · {item.address.city} ·{' '}
                {day(item.createdAt)}
              </small>
              <span className="line-clamp-1 text-sm">{item.description}</span>
            </span>
            <span className="flex shrink-0 items-center gap-3">
              {item.totalPaise > 0 && (
                <strong>{rupees(item.totalPaise)}</strong>
              )}
              <StatusBadge status={item.status} />
            </span>
          </Link>
        </li>
      ))}
    </ul>
  )
}
