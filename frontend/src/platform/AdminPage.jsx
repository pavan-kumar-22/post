import { useState } from 'react'
import { Updates } from './CustomerJobs.jsx'
import {
  Costing,
  Customer,
  ExpenseForm,
  MaterialList,
  QuoteBuilder,
} from './JobWork.jsx'
import AdminConfig from './AdminConfig.jsx'
import AdminDealers from './AdminDealers.jsx'
import AdminMonitor from './AdminMonitor.jsx'
import AdminOrdersPos from './AdminOrdersPos.jsx'
import AdminShops from './AdminShops.jsx'
import MaterialRules from './MaterialRules.jsx'
import {
  call,
  CATEGORIES,
  openPdf,
  rupees,
  STATUS,
  toPaise,
  UNITS,
  useData,
} from './shared.js'
import { Action, Field, Form, JobList, Problem, SignedIn } from './ui.jsx'

function Assign({ id, reload }) {
  const { data: staff, error } = useData('/admin/staff')
  return (
    <Form
      button="Plan visit (Direct team)"
      run={async (v) => {
        await call(`/admin/enquiries/${id}/assign`, {
          staffId: v.staffId,
          visitAt: new Date(v.visitAt).toISOString(),
        })
        reload()
      }}
    >
      <Problem text={error} />
      <label>
        Field staff
        <select name="staffId" required>
          {staff?.map((person) => (
            <option value={person.id} key={person.id}>
              {person.name} ({person.phone})
            </option>
          ))}
        </select>
      </label>
      <Field label="Visit date and time" name="visitAt" type="datetime-local" />
    </Form>
  )
}

function Job({ id }) {
  const job = useData(`/enquiries/${id}`)
  const costing = useData(`/admin/enquiries/${id}/costing`)
  if (!job.data) return <Problem text={job.error} />
  const { status, updates } = job.data
  const is = (...statuses) => statuses.includes(status)
  const reload = () => {
    job.reload()
    costing.reload()
  }
  const post = (step) => async () => {
    await call(`/admin/enquiries/${id}/${step}`, undefined, 'POST')
    reload()
  }

  return (
    <div className="admin-section">
      <p>
        <a href="/admin">← Back to Admin</a>
      </p>
      <h2>
        {STATUS[status] ?? status} ({job.data.fulfilmentType})
      </h2>
      <Customer job={job.data} />
      <div className="row-inline">
        {job.data.quote && (
          <button
            type="button"
            onClick={() => openPdf(`/pdf/enquiries/${id}/quote`)}
          >
            Quote PDF (v{job.data.quoteVersion || 1})
          </button>
        )}
        {job.data.contract && (
          <button
            type="button"
            onClick={() => openPdf(`/pdf/enquiries/${id}/contract`)}
          >
            Signed Contract PDF
          </button>
        )}
      </div>

      {is('NEW', 'ASSIGNED', 'LEAD_SENT') && (
        <>
          <Assign id={id} reload={reload} />
          <Action
            run={async () => {
              await call(`/admin/enquiries/${id}/dispatch-leads`, {})
              reload()
            }}
          >
            Dispatch Lead to Eligible Dealers
          </Action>
        </>
      )}

      {is('MEASURED', 'QUOTE_DRAFT', 'QUOTED') && (
        <QuoteBuilder path={`/admin/enquiries/${id}/quote`} reload={reload} />
      )}
      {is('QUOTE_DRAFT') && (
        <Action run={post('send-quote')}>Send quote to customer</Action>
      )}
      {job.data.totalPaise > 0 && job.data.payments.length === 0 && (
        <Action
          run={async () => {
            await call(`/admin/enquiries/${id}/milestones`, {
              milestones: [
                { title: 'Advance', percent: 40 },
                { title: 'Mid-work milestone', percent: 30 },
                { title: 'Pre-finishing milestone', percent: 20 },
                { title: 'Final inspection balance', percent: 10 },
              ],
            })
            reload()
          }}
        >
          Apply 40 / 30 / 20 / 10 Milestones
        </Action>
      )}

      {job.data.milestones?.length > 0 && (
        <div className="stop">
          <strong>Milestones</strong>
          {job.data.milestones.map((m) => (
            <div key={m.id}>
              <p className="price">
                <span>
                  {m.seq}. {m.title} ({m.percent}%)
                </span>
                <span>
                  {rupees(m.amountPaise)} · {m.status}
                  {m.approvedAt && ' · work approved'}
                </span>
              </p>
              {!m.approvedAt && is('IN_PROGRESS', 'WORK_DONE') && (
                <Action
                  run={async () => {
                    await call(
                      `/admin/enquiries/${id}/milestones/${m.id}/approve`,
                      undefined,
                      'POST',
                    )
                    reload()
                  }}
                >
                  Approve work for stage {m.seq}
                </Action>
              )}
            </div>
          ))}
        </div>
      )}

      {is('APPROVED', 'ADVANCE_PAID', 'IN_PROGRESS', 'WORK_DONE') && (
        <Form
          button="Propose Change Order"
          run={async (v) => {
            await call(`/admin/enquiries/${id}/change-orders`, {
              description: v.description,
              amountDeltaPaise: toPaise(v.amount),
            })
            reload()
          }}
        >
          <h3>Change Order</h3>
          <Field label="Scope change description" name="description" />
          <Field
            label="Amount delta (Rs, minus to reduce)"
            name="amount"
            type="number"
            step="any"
          />
        </Form>
      )}

      {job.data.changeOrders?.length > 0 && (
        <div className="stop">
          <strong>Change Orders</strong>
          {job.data.changeOrders.map((co) => (
            <p className="price" key={co.id}>
              <span>{co.description}</span>
              <span>
                {rupees(co.amountDeltaPaise)} · {co.status}
              </span>
            </p>
          ))}
        </div>
      )}

      {is('WORK_DONE') && (
        <Action run={post('inspection')}>Work checked and passed</Action>
      )}
      <MaterialList items={job.data.materialList} />
      <Updates updates={updates} />
      {costing.data && <Costing data={costing.data} />}
      <ExpenseForm path={`/admin/enquiries/${id}/expenses`} reload={reload} />
    </div>
  )
}

function RateCard() {
  const { data: items, error, reload } = useData('/admin/service-items')
  const money = { type: 'number', min: '0', step: 'any' }

  return (
    <div className="admin-section">
      <h2>Rate card (price and our cost per unit)</h2>
      <Problem text={error} />
      {items?.map((item) => (
        <details key={item.id}>
          <summary>
            {item.name} {item.nameTe}: {rupees(item.ratePaise)}{' '}
            {UNITS[item.unit]}
            {!item.active && ' (hidden)'}
          </summary>
          <p>
            Our cost: material {rupees(item.materialCostPaise)} +{' '}
            {item.wastagePct}% wastage, labour {rupees(item.labourCostPaise)}
          </p>
          <Form
            button="Change price and cost"
            run={async (v) => {
              await call(
                `/admin/service-items/${item.id}`,
                {
                  ratePaise: toPaise(v.rate),
                  materialCostPaise: toPaise(v.material),
                  labourCostPaise: toPaise(v.labour),
                  active: v.active === 'yes',
                },
                'PATCH',
              )
              reload()
            }}
          >
            <Field
              label="Selling price (Rs)"
              name="rate"
              {...money}
              defaultValue={item.ratePaise / 100}
            />
            <Field
              label="Material cost (Rs)"
              name="material"
              {...money}
              defaultValue={item.materialCostPaise / 100}
            />
            <Field
              label="Labour cost (Rs)"
              name="labour"
              {...money}
              defaultValue={item.labourCostPaise / 100}
            />
            <label>
              Show on website
              <select name="active" defaultValue={item.active ? 'yes' : 'no'}>
                <option value="yes">Yes</option>
                <option value="no">No</option>
              </select>
            </label>
          </Form>
          <MaterialRules item={item} reload={reload} />
        </details>
      ))}
      <Form
        button="Add to rate card"
        run={async (v) => {
          await call('/admin/service-items', {
            category: v.category,
            name: v.name,
            nameTe: v.nameTe,
            unit: v.unit,
            ratePaise: toPaise(v.rate),
            materialCostPaise: toPaise(v.material),
            labourCostPaise: toPaise(v.labour),
            wastagePct: Number(v.wastage),
            minUnits: Number(v.minUnits),
          })
          reload()
        }}
      >
        <h2>New work type</h2>
        <label>
          Category
          <select name="category">
            {Object.entries(CATEGORIES).map(([key, name]) => (
              <option value={key} key={key}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <Field label="Name" name="name" />
        <Field label="Telugu name" name="nameTe" required={false} />
        <label>
          Measured by
          <select name="unit">
            {Object.entries(UNITS).map(([key, name]) => (
              <option value={key} key={key}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <Field label="Selling price per unit (Rs)" name="rate" {...money} />
        <Field label="Material cost per unit (Rs)" name="material" {...money} />
        <Field label="Labour cost per unit (Rs)" name="labour" {...money} />
        <Field
          label="Material wastage %"
          name="wastage"
          {...money}
          defaultValue="0"
        />
        <Field
          label="Minimum units charged"
          name="minUnits"
          {...money}
          defaultValue="0"
        />
      </Form>
    </div>
  )
}

const TABS = [
  ['monitor', 'Monitor & Commissions'],
  ['config', 'Customer App Config'],
  ['orders', 'Orders & POS'],
  ['services', 'Services & Rate Card'],
  ['shops', 'Shops & Categories'],
  ['dealers', 'Dealers & Leads'],
]

function Home() {
  const [tab, setTab] = useState('monitor')
  return (
    <>
      <div className="tabs">
        {TABS.map(([id, label]) => (
          <button
            key={id}
            type="button"
            className={tab === id ? 'tab active' : 'tab'}
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </div>
      {tab === 'monitor' && <AdminMonitor />}
      {tab === 'config' && <AdminConfig />}
      {tab === 'orders' && <AdminOrdersPos />}
      {tab === 'services' && (
        <div className="admin-section">
          <h2>Service requests</h2>
          <JobList
            path="/admin/enquiries"
            base="/admin/jobs"
            empty="No requests yet."
          />
          <Form
            button="Add field staff"
            run={(values) => call('/admin/staff', values)}
          >
            <h2>Field staff</h2>
            <Field label="Name" name="name" />
            <Field label="Mobile number" name="phone" type="tel" />
          </Form>
          <RateCard />
        </div>
      )}
      {tab === 'shops' && <AdminShops />}
      {tab === 'dealers' && <AdminDealers />}
    </>
  )
}

export default function AdminPage({ id }) {
  return (
    <div className="card wide dashboard">
      <h1>Admin Control Center</h1>
      <SignedIn role="ADMIN">{id ? <Job id={id} /> : <Home />}</SignedIn>
    </div>
  )
}
