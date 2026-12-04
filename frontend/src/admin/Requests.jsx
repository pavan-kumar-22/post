import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useData } from '@shared/api.js'
import { Loading, PageTitle } from '@shared/ui.jsx'
import { GROUPS } from './filters.js'
import RequestRows from './RequestRows.jsx'

export default function Requests() {
  const { data, error, reload } = useData('/admin/enquiries')
  const [params, setParams] = useSearchParams()
  const [search, setSearch] = useState('')
  const show = GROUPS[params.get('show')] ? params.get('show') : ''
  if (!data) return <Loading error={error} />

  const words = search.trim().toLowerCase()
  const found = data.filter(
    (item) =>
      (!show || GROUPS[show].statuses.includes(item.status)) &&
      (!words ||
        `${item.requestNo} ${item.address.name} ${item.address.phone} ${item.address.city}`
          .toLowerCase()
          .includes(words)),
  )

  return (
    <>
      <PageTitle title="Customer requests">
        <button type="button" className="btn btn-outline" onClick={reload}>
          Refresh
        </button>
      </PageTitle>
      <div className="mb-4 grid gap-2 sm:grid-cols-[1fr_14rem]">
        <input
          type="search"
          aria-label="Search requests"
          placeholder="Search by request ID, name, mobile or town"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <select
          aria-label="Filter by stage"
          value={show}
          onChange={(event) =>
            setParams(event.target.value ? { show: event.target.value } : {})
          }
        >
          <option value="">All stages</option>
          {Object.entries(GROUPS).map(([key, group]) => (
            <option key={key} value={key}>
              {group.label}
            </option>
          ))}
        </select>
      </div>
      <RequestRows requests={found} empty="No requests here." />
    </>
  )
}
