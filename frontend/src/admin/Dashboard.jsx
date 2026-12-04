import { Link } from 'react-router-dom'
import { rupees, useData } from '@shared/api.js'
import { Loading, PageTitle } from '@shared/ui.jsx'
import { GROUPS } from './filters.js'
import RequestRows from './RequestRows.jsx'

function Stat({ label, value, to }) {
  const body = (
    <>
      <small className="text-muted">{label}</small>
      <strong className="text-2xl">{value}</strong>
    </>
  )
  return to ? (
    <Link
      to={to}
      className="card gap-1 p-4 text-ink no-underline hover:border-brand-500 sm:p-4"
    >
      {body}
    </Link>
  ) : (
    <div className="card gap-1 p-4 sm:p-4">{body}</div>
  )
}

export default function Dashboard() {
  const overview = useData('/admin/overview')
  const requests = useData('/admin/enquiries')
  if (!overview.data || !requests.data) {
    return <Loading error={overview.error ?? requests.error} />
  }
  const { statuses, collectedPaise, pendingPaise } = overview.data
  const count = (list) =>
    statuses
      .filter((row) => !list || list.includes(row.status))
      .reduce((sum, row) => sum + row.count, 0)
  const waiting = requests.data.filter((item) =>
    ['NEW', 'MEASURED', 'QUOTE_DRAFT', 'WORK_DONE'].includes(item.status),
  )

  return (
    <>
      <PageTitle title="Dashboard" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="All requests" value={count()} to="/requests" />
        {Object.entries(GROUPS).map(([key, group]) => (
          <Stat
            key={key}
            label={group.label}
            value={count(group.statuses)}
            to={`/requests?show=${key}`}
          />
        ))}
        <Stat label="Money collected" value={rupees(collectedPaise)} />
        <Stat label="Still to collect" value={rupees(pendingPaise)} />
      </div>
      <h2 className="mt-8 mb-3">Needs your action</h2>
      <RequestRows requests={waiting} empty="Nothing is waiting for you." />
    </>
  )
}
