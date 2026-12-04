import { call, useData } from '@shared/api.js'
import { Empty, Field, Loading, PageTitle, SubmitForm } from '@shared/ui.jsx'

export default function Team() {
  const { data: staff, error, reload } = useData('/admin/staff')
  if (!staff) return <Loading error={error} />

  return (
    <>
      <PageTitle title="Team" text="People who visit sites and do the work." />
      <div className="grid items-start gap-4 md:grid-cols-2">
        <section className="card">
          <h2>Members</h2>
          {staff.length === 0 && <Empty>No members yet.</Empty>}
          {staff.map((person) => (
            <p className="price" key={person.id}>
              <span>{person.name}</span>
              <a href={`tel:${person.phone}`}>{person.phone}</a>
            </p>
          ))}
        </section>
        <section className="card">
          <h2>Add a member</h2>
          <SubmitForm
            button="Add"
            reset
            run={async (v) => {
              await call('/admin/staff', {
                body: { name: v.name, phone: v.phone },
              })
              reload()
            }}
          >
            <Field label="Name" name="name" required />
            <Field
              label="Mobile number"
              name="phone"
              type="tel"
              pattern="(\+91)?[6-9][0-9]{9}"
              required
            />
          </SubmitForm>
        </section>
      </div>
    </>
  )
}
