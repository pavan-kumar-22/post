import { tr } from '@shared/i18n/translate.js'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { rupees, useData } from '@shared/api.js'
import { CATEGORY_NAMES, PRICE_UNITS } from '@shared/status.js'
import { DesignPhoto, Empty, Loading, PageTitle } from '@shared/ui.jsx'
import MaterialRules from '../platform/MaterialRules.jsx'
import { Materials, PriceCheck, Questions } from '../platform/AdminServices.jsx'
import DesignForm from './DesignForm.jsx'

export function Designs() {
  const { data, error } = useData('/admin/service-items')
  if (!data) return <Loading error={error} />

  return (
    <>
      <PageTitle
        title="Designs & prices"
        text="What you add here appears on the customer website."
      >
        <Link to="/services/new" className="btn btn-primary">
          Add design
        </Link>
      </PageTitle>
      {data.length === 0 && (
        <Empty>No designs yet. Add your first one with a photo.</Empty>
      )}
      <div className="grid-cards">
        {data.map((item) => (
          <Link
            key={item.id}
            to={`/services/${item.id}`}
            className="card gap-0 overflow-hidden p-0 text-ink no-underline hover:border-brand-500 sm:p-0"
          >
            <DesignPhoto url={item.images[0]} name={item.name} />
            <span className="flex flex-col gap-1 p-4">
              <strong>
                {item.name} <span lang="te">{item.nameTe}</span>
              </strong>
              <small className="text-muted">
                {CATEGORY_NAMES[item.category]}
              </small>
              <span>
                {item.priceMethod === 'RATE'
                  ? `${rupees(item.ratePaise)} ${PRICE_UNITS[item.unit]}`
                  : tr('Cost + {0}%', item.marginBps / 100)}
              </span>
              {!item.active && (
                <span className="badge badge-done self-start">Hidden</span>
              )}
            </span>
          </Link>
        ))}
      </div>
    </>
  )
}

export function NewDesign() {
  const navigate = useNavigate()
  return (
    <>
      <Link to="/services">← All designs</Link>
      <PageTitle title="Add design" />
      <DesignForm onSaved={(item) => navigate(`/services/${item.id}`)} />
    </>
  )
}

export function EditDesign() {
  const { id } = useParams()
  const items = useData('/admin/service-items')
  const materials = useData('/admin/materials')
  if (!items.data) return <Loading error={items.error} />
  const item = items.data.find((entry) => entry.id === id)
  if (!item) return <Empty>This design was not found.</Empty>

  return (
    <>
      <Link to="/services">← All designs</Link>
      <PageTitle title={item.name} />
      <DesignForm key={item.id} item={item} onSaved={items.reload} />

      <details className="mt-4">
        <summary>Material list and formulas (optional, for exact cost)</summary>
        <div className="admin-section">
          <MaterialRules
            item={item}
            list={materials.data ?? []}
            reload={items.reload}
          />
        </div>
      </details>
      <details className="mt-2">
        <summary>Questions to ask (optional)</summary>
        <div className="admin-section">
          <Questions item={item} reload={items.reload} />
        </div>
      </details>
      <details className="mt-2">
        <summary>Check the price for a size</summary>
        <div className="admin-section">
          <PriceCheck key={item.materials.length} item={item} />
        </div>
      </details>
    </>
  )
}

export function MaterialPrices() {
  const { data, error, reload } = useData('/admin/materials')
  if (!data) return <Loading error={error} />
  return (
    <div className="admin-section">
      <Materials materials={data} reload={reload} />
    </div>
  )
}
