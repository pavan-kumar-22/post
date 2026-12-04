import { Link, useParams } from 'react-router-dom'
import { SERVICES } from '@shared/business.js'
import { PageTitle } from '@shared/ui.jsx'
import { ServiceArt } from '../art.jsx'
import { DesignGrid } from './Designs.jsx'
import { NotFound } from './Info.jsx'

export function ServiceCard({ service }) {
  return (
    <article className="card overflow-hidden p-0 sm:p-0">
      <ServiceArt slug={service.slug} className="aspect-video" />
      <div className="flex flex-1 flex-col gap-3 p-4 sm:p-6">
        <h3 className="text-lg">
          {service.title}
          <small className="block font-normal text-muted" lang="te">
            {service.titleTe}
          </small>
        </h3>
        <p className="m-0 text-sm text-muted">{service.summary}</p>
        <div className="mt-auto flex flex-wrap gap-2">
          <Link
            to={`/request?service=${service.slug}`}
            className="btn btn-primary"
          >
            Request service
          </Link>
          <Link to={`/services/${service.slug}`} className="btn btn-outline">
            Details
          </Link>
        </div>
      </div>
    </article>
  )
}

export function Services() {
  return (
    <div className="container-page py-8">
      <PageTitle
        title="Services"
        text="Every job is made to your sizes and design."
      />
      <div className="grid gap-4 md:grid-cols-2">
        {SERVICES.map((service) => (
          <ServiceCard key={service.slug} service={service} />
        ))}
      </div>
      <DesignGrid title="Designs and prices" />
    </div>
  )
}

export function ServiceDetail() {
  const { slug } = useParams()
  const service = SERVICES.find((entry) => entry.slug === slug)
  if (!service) return <NotFound />

  return (
    <div className="container-page py-8">
      <ServiceArt slug={slug} className="mb-5 h-44 rounded-card sm:h-64" />
      <PageTitle title={service.title} text={service.summary}>
        <Link to={`/request?service=${slug}`} className="btn btn-accent">
          Request service
        </Link>
      </PageTitle>
      <DesignGrid service={service} title="Choose a design" />
      <div className="mt-8 grid gap-4 md:grid-cols-2">
        <section className="card">
          <h2>Work we do</h2>
          <ul className="m-0 flex flex-col gap-2 pl-5">
            {service.workTypes.map((work) => (
              <li key={work.name}>{work.name}</li>
            ))}
          </ul>
        </section>
        <section className="card">
          <h2>Materials you can choose</h2>
          <ul className="m-0 flex flex-col gap-2 pl-5">
            {service.materials.map((material) => (
              <li key={material}>{material}</li>
            ))}
          </ul>
          <p className="note m-0">
            Something different? Describe it in your request.
          </p>
        </section>
      </div>
    </div>
  )
}
