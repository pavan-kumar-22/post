import { tr } from '@shared/i18n/translate.js'
import { call, day, useData } from '@shared/api.js'
import { ActionButton, Field, SubmitForm, WorkOrderCard } from '@shared/ui.jsx'

const OPEN = ['ADVANCE_PAID', 'IN_PROGRESS', 'WORK_DONE']

function Hold({ job, base, reload }) {
  if (job.onHold) {
    return (
      <ActionButton
        tone="accent"
        run={async () => {
          await call(`${base}/hold`, { body: { hold: false } })
          reload()
        }}
      >
        Resume the work
      </ActionButton>
    )
  }
  return (
    <details>
      <summary>Put the work on hold</summary>
      <SubmitForm
        className="py-2"
        button="Put on hold"
        run={async ({ reason }) => {
          await call(`${base}/hold`, { body: { hold: true, reason } })
          reload()
        }}
      >
        <Field label="Why (the customer sees this)" name="reason" required />
      </SubmitForm>
    </details>
  )
}

/** Who does the job and when. Made once the advance is received. */
export default function WorkOrder({ job, base, reload }) {
  const { data: staff } = useData('/admin/staff')
  const open = OPEN.includes(job.status)
  if (!open && !job.workOrderNo) return null

  return (
    <section className="card">
      <h2>Work order</h2>
      <WorkOrderCard job={job} />
      {open && (
        <>
          <SubmitForm
            button={job.workOrderNo ? 'Update work order' : 'Create work order'}
            run={async (v) => {
              await call(`${base}/work-order`, {
                body: {
                  ...(v.supervisorId && { supervisorId: v.supervisorId }),
                  crew: v.crew
                    .split('\n')
                    .map((name) => name.trim())
                    .filter(Boolean),
                  startOn: v.startOn,
                  expectedOn: v.expectedOn,
                },
              })
              reload()
            }}
          >
            <div className="grid-form">
              <Field
                label="Start date"
                name="startOn"
                type="date"
                defaultValue={job.startOn ?? ''}
                required
              />
              <Field
                label="Expected completion"
                name="expectedOn"
                type="date"
                defaultValue={job.expectedOn ?? ''}
                required
              />
              <label>
                Supervisor
                <select
                  name="supervisorId"
                  defaultValue={job.supervisorId ?? ''}
                >
                  <option value="">Not chosen</option>
                  {staff?.map((person) => (
                    <option key={person.id} value={person.id}>
                      {person.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Team (one name on each line)
                <textarea
                  name="crew"
                  defaultValue={(job.crew ?? []).join('\n')}
                />
              </label>
            </div>
          </SubmitForm>
          <Hold job={job} base={base} reload={reload} />
        </>
      )}
      {job.startOn && (
        <small className="text-muted">
          {tr('Planned {0} to {1}', day(job.startOn), day(job.expectedOn))}
        </small>
      )}
    </section>
  )
}
