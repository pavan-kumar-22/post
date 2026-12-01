import { Updates } from './CustomerJobs.jsx'
import {
  Costing,
  Customer,
  ExpenseForm,
  MaterialList,
  QuoteBuilder,
} from './JobWork.jsx'
import AdminShops from './AdminShops.jsx'
import MaterialRules from './MaterialRules.jsx'
import {
  call,
  CATEGORIES,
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
      button="Plan visit"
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
    <>
      <h2>{STATUS[status]}</h2>
      <Customer job={job.data} />
      {is('NEW', 'ASSIGNED') && <Assign id={id} reload={reload} />}
      {is('MEASURED', 'QUOTE_DRAFT', 'QUOTED') && (
        <QuoteBuilder path={`/admin/enquiries/${id}/quote`} reload={reload} />
      )}
      {is('QUOTE_DRAFT') && (
        <Action run={post('send-quote')}>Send quote to customer</Action>
      )}
      {is('WORK_DONE') && (
        <Action run={post('inspection')}>Work checked and passed</Action>
      )}
      <MaterialList items={job.data.materialList} />
      <Updates updates={updates} />
      {costing.data && <Costing data={costing.data} />}
      <ExpenseForm path={`/admin/enquiries/${id}/expenses`} reload={reload} />
    </>
  )
}

function RateCard() {
  const { data: items, error, reload } = useData('/admin/service-items')
  const money = { type: 'number', min: '0', step: 'any' }

  return (
    <>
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
    </>
  )
}

function Home() {
  return (
    <>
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
      <AdminShops />
    </>
  )
}

export default function AdminPage({ id }) {
  return (
    <div className="card wide">
      <h1>Admin</h1>
      <SignedIn role="ADMIN">{id ? <Job id={id} /> : <Home />}</SignedIn>
    </div>
  )
}
