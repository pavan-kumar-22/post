import { useState } from 'react'
import { tr } from '@shared/i18n/translate.js'
import { download, rupees, useData } from '@shared/api.js'
import { CATEGORY_NAMES, STATUS } from '@shared/status.js'
import { Empty, Loading, PageTitle } from '@shared/ui.jsx'

const METHODS = {
  ONLINE: 'Online',
  CASH: 'Cash',
  UPI: 'UPI',
  BANK: 'Bank',
  CHEQUE: 'Cheque',
}

function Stat({ label, value, hint }) {
  return (
    <div className="card gap-1 p-4 sm:p-4">
      <small className="text-muted">{label}</small>
      <strong className="text-2xl">{value}</strong>
      {hint && <small className="text-muted">{hint}</small>}
    </div>
  )
}

/** A table that scrolls sideways on a phone instead of breaking the page. */
function Table({ head, rows, empty }) {
  if (!rows.length) return <Empty>{empty}</Empty>
  return (
    <div className="overflow-x-auto rounded-card border border-line bg-surface">
      <table>
        <thead>
          <tr>
            {head.map((name, index) => (
              <th key={name} className={index ? 'text-right' : ''}>
                {name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i}>
              {row.map((cell, index) => (
                <td key={index} className={index ? 'text-right' : ''}>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

const csvCell = (value) => `"${String(value).replaceAll('"', '""')}"`

function exportJobs(jobs) {
  const lines = [
    [
      'Request',
      'Customer',
      'Work',
      'Status',
      'Sales (no GST)',
      'Cost',
      'Cost is',
      'Profit',
    ],
    ...jobs.map((job) => [
      job.requestNo,
      job.customer,
      CATEGORY_NAMES[job.category] ?? job.category,
      STATUS[job.status]?.label ?? job.status,
      job.salesPaise / 100,
      job.costPaise / 100,
      job.costIs.toLowerCase(),
      job.profitPaise / 100,
    ]),
  ].map((row) => row.map(csvCell).join(','))
  download(
    new File(['﻿' + lines.join('\n')], 'jobs-profit.csv', { type: 'text/csv' }),
  )
}

export default function Reports() {
  const [range, setRange] = useState({ from: '', to: '' })
  const query = new URLSearchParams(
    Object.entries(range).filter(([, value]) => value),
  ).toString()
  const { data, error } = useData(`/admin/reports${query ? `?${query}` : ''}`)
  const set = (key) => (event) =>
    setRange({ ...range, [key]: event.target.value })
  const percent = (part, whole) =>
    whole ? `${Math.round((part * 100) / whole)}%` : '-'

  return (
    <>
      <PageTitle
        title="Reports"
        text="Business figures for the dates you choose."
      />
      <div className="mb-5 grid max-w-md grid-cols-2 gap-3">
        <label>
          From
          <input
            type="date"
            value={range.from}
            max={range.to || undefined}
            onChange={set('from')}
          />
        </label>
        <label>
          To
          <input
            type="date"
            value={range.to}
            min={range.from || undefined}
            onChange={set('to')}
          />
        </label>
      </div>
      {!data ? (
        <Loading error={error} />
      ) : (
        <div className="flex flex-col gap-8">
          <section>
            <h2 className="mb-3">Requests and quotations</h2>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Stat label="Requests" value={data.funnel.requests} />
              <Stat label="Quotations sent" value={data.funnel.quoted} />
              <Stat
                label="Accepted (contracts)"
                value={data.funnel.contracts}
                hint={tr(
                  'Quotation conversion {0}',
                  percent(data.funnel.contracts, data.funnel.quoted),
                )}
              />
              <Stat
                label="Contract value"
                value={rupees(data.funnel.contractPaise)}
                hint="with GST"
              />
            </div>
            <h3 className="mt-5 mb-2">By type of work</h3>
            <Table
              head={['Work', 'Requests', 'Contracts', 'Contract value']}
              empty="No requests in these dates."
              rows={data.byCategory.map((row) => [
                CATEGORY_NAMES[row.category] ?? row.category,
                row.requests,
                row.contracts,
                rupees(row.contractPaise),
              ])}
            />
          </section>

          <section>
            <h2 className="mb-3">Money</h2>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Stat
                label="Collected"
                value={rupees(data.money.collectedPaise)}
                hint="in these dates"
              />
              <Stat
                label="Still to collect"
                value={rupees(data.money.outstandingPaise)}
                hint="all open contracts, today"
              />
              <Stat
                label="Sales (no GST)"
                value={rupees(data.profit.salesPaise)}
              />
              <Stat
                label="Profit"
                value={rupees(data.profit.profitPaise)}
                hint={tr(
                  'Margin {0}',
                  percent(data.profit.profitPaise, data.profit.salesPaise),
                )}
              />
            </div>
            <h3 className="mt-5 mb-2">Received by</h3>
            <Table
              head={['Method', 'Payments', 'Amount']}
              empty="No payments in these dates."
              rows={data.money.byMethod.map((row) => [
                METHODS[row.method] ?? row.method,
                row.payments,
                rupees(row.totalPaise),
              ])}
            />
            <h3 className="mt-5 mb-2">Project expenses</h3>
            <Table
              head={['Kind', 'Amount']}
              empty="No expenses recorded."
              rows={data.expenses.map((row) => [
                row.type.toLowerCase(),
                rupees(row.totalPaise),
              ])}
            />
          </section>

          <section>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2>Profit by job</h2>
              {data.jobs.length > 0 && (
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => exportJobs(data.jobs)}
                >
                  Download as spreadsheet
                </button>
              )}
            </div>
            <Table
              head={['Request', 'Customer', 'Sales', 'Cost', 'Profit']}
              empty="No contracts in these dates."
              rows={data.jobs.map((job) => [
                job.requestNo,
                job.customer,
                rupees(job.salesPaise),
                <span key="c">
                  {rupees(job.costPaise)}
                  <small className="block text-muted">
                    {job.costIs.toLowerCase()}
                  </small>
                </span>,
                <strong
                  key="p"
                  className={job.profitPaise < 0 ? 'text-danger' : ''}
                >
                  {rupees(job.profitPaise)}
                </strong>,
              ])}
            />
            <p className="mt-2 text-sm text-muted">
              Cost is what you recorded as spent. Until you record any, it is
              the cost expected from the estimate. Sales leave out GST.
            </p>
          </section>

          <section>
            <h2 className="mb-3">Customers</h2>
            <Table
              head={[
                'Customer',
                'Mobile',
                'Requests',
                'Contracts',
                'Contract value',
              ]}
              empty="No customers in these dates."
              rows={data.customers.map((row) => [
                row.name || '-',
                row.phone,
                row.requests,
                row.contracts,
                rupees(row.contractPaise),
              ])}
            />
          </section>
        </div>
      )}
    </>
  )
}
