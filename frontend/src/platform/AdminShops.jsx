import { addressFrom } from './address.js'
import AddressFields from './AddressFields.jsx'
import { call, rupees, useData } from './shared.js'
import { Field, Form, Problem } from './ui.jsx'

/** The office side of online sales: totals, categories and shops. */
export default function AdminShops() {
  const summary = useData('/admin/summary')
  const categories = useData('/categories')
  const shops = useData('/shops')

  return (
    <>
      <h2>Overview</h2>
      <Problem text={summary.error} />
      {summary.data && (
        <>
          <p>
            {summary.data.shops} shops · {summary.data.paidOrders} paid orders
            · {summary.data.newEnquiries} new service requests · refunds due{' '}
            {rupees(summary.data.refundDuePaise)}
          </p>
          {summary.data.accounts.map((row) => (
            <p className="price" key={row.account}>
              <span>{row.account.replaceAll('_', ' ')}</span>
              <span>
                in {rupees(row.debitPaise)} · out {rupees(row.creditPaise)}
              </span>
            </p>
          ))}
        </>
      )}

      <Form
        button="Add category"
        run={async (v) => {
          await call('/admin/categories', {
            name: v.name,
            commissionBps: Math.round(Number(v.commission) * 100),
          })
          categories.reload()
        }}
      >
        <h2>Product categories</h2>
        <p>
          {categories.data
            ?.map((c) => `${c.name} (${c.commissionBps / 100}%)`)
            .join(', ') || 'None yet'}
        </p>
        <Field label="Category name" name="name" />
        <Field
          label="Your commission %"
          name="commission"
          type="number"
          min="0"
          max="100"
          step="0.01"
        />
      </Form>

      <Form
        button="Add shop"
        run={async (v) => {
          const { name: _name, ...place } = addressFrom(v)
          await call('/admin/shops', {
            ...place,
            name: v.name,
            ownerPhone: v.ownerPhone,
          })
          shops.reload()
          summary.reload()
        }}
      >
        <h2>Shops</h2>
        <p>{shops.data?.map((shop) => shop.name).join(', ') || 'None yet'}</p>
        <Field label="Owner's mobile number" name="ownerPhone" type="tel" />
        <AddressFields nameLabel="Shop name" />
      </Form>
    </>
  )
}
