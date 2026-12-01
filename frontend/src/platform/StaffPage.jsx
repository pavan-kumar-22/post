import { Updates } from './CustomerJobs.jsx'
import {
  Customer,
  ExpenseForm,
  MaterialList,
  QuoteBuilder,
} from './JobWork.jsx'
import { call, STATUS, useData } from './shared.js'
import { Field, Form, JobList, Problem, SignedIn } from './ui.jsx'

function Measure({ id, reload }) {
  return (
    <Form
      button="Save measurement"
      run={async (v) => {
        await call(`/staff/jobs/${id}/measurements`, {
          items: [
            {
              name: v.name,
              lengthFt: Number(v.length),
              ...(v.width && { widthFt: Number(v.width) }),
              qty: Number(v.qty),
              note: v.note,
            },
          ],
        })
        reload()
      }}
    >
      <h2>Site measurement</h2>
      <Field label="Item" name="name" />
      <Field label="Length (feet)" name="length" type="number" step="any" />
      <Field
        label="Width or height (feet)"
        name="width"
        type="number"
        step="any"
        required={false}
      />
      <Field label="Quantity" name="qty" type="number" defaultValue="1" />
      <Field label="Note" name="note" required={false} />
    </Form>
  )
}

function Job({ id }) {
  const { data: job, error, reload } = useData(`/enquiries/${id}`)
  if (!job) return <Problem text={error} />
  const is = (...statuses) => statuses.includes(job.status)

  return (
    <>
      <h2>{STATUS[job.status]}</h2>
      <Customer job={job} />
      {is('ASSIGNED', 'MEASURED', 'QUOTE_DRAFT') && (
        <Measure id={id} reload={reload} />
      )}
      {is('MEASURED', 'QUOTE_DRAFT') && (
        <QuoteBuilder path={`/staff/jobs/${id}/quote`} reload={reload} />
      )}
      {is('ADVANCE_PAID', 'IN_PROGRESS') && (
        <Form
          button="Update progress"
          run={async (v) => {
            await call(`/staff/jobs/${id}/progress`, {
              note: v.note,
              percent: Number(v.percent),
            })
            reload()
          }}
        >
          <Field label="What was done" name="note" />
          <Field
            label="Percent complete (100 = finished)"
            name="percent"
            type="number"
            min="0"
            max="100"
          />
        </Form>
      )}
      <MaterialList items={job.materialList} />
      <Updates updates={job.updates} />
      <ExpenseForm path={`/staff/jobs/${id}/expenses`} />
    </>
  )
}

export default function StaffPage({ id }) {
  return (
    <div className="card wide">
      <h1>Field staff</h1>
      <SignedIn role="FIELD_STAFF">
        {id ? (
          <Job id={id} />
        ) : (
          <JobList path="/staff/jobs" base="/staff" empty="No jobs for you." />
        )}
      </SignedIn>
    </div>
  )
}
