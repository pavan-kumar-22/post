import { Link } from 'react-router-dom'
import { BUSINESS, SERVICES, STEPS, WHY_US } from '@shared/business.js'
import { ServiceArt } from '../art.jsx'
import { DesignGrid } from './Designs.jsx'
import { ServiceCard } from './Services.jsx'

export default function Home() {
  return (
    <>
      <section className="bg-linear-to-br from-brand-900 to-brand-600 text-white">
        <div className="container-page grid items-center gap-8 py-10 md:grid-cols-2 md:py-16">
          <div>
            <h1 className="text-3xl sm:text-4xl lg:text-5xl">
              {BUSINESS.headline}
            </h1>
            <p className="mt-3 text-brand-100 sm:text-lg">
              {BUSINESS.subheading}
            </p>
            <div className="mt-6 flex flex-col gap-3 sm:flex-row">
              <Link to="/request" className="btn btn-accent">
                Request quotation
              </Link>
              <Link to="/services" className="btn btn-light">
                See services
              </Link>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            {SERVICES.map((service) => (
              <ServiceArt
                key={service.slug}
                slug={service.slug}
                className="aspect-4/5 rounded-card shadow-card"
              />
            ))}
          </div>
        </div>
      </section>

      <section className="container-page mt-10">
        <h2 className="mb-4">Our services</h2>
        <div className="grid gap-4 md:grid-cols-2">
          {SERVICES.map((service) => (
            <ServiceCard key={service.slug} service={service} />
          ))}
        </div>
      </section>

      <div className="container-page">
        <DesignGrid title="Designs and prices" limit={8} />
      </div>

      <section className="container-page mt-10">
        <h2 className="mb-4">How it works</h2>
        <ol className="grid-cards m-0 list-none p-0">
          {STEPS.map(([title, text], index) => (
            <li key={title} className="card">
              <span className="grid size-9 place-items-center rounded-full bg-brand-100 font-bold text-brand-700">
                {index + 1}
              </span>
              <h3>{title}</h3>
              <p className="m-0 text-sm text-muted">{text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="container-page mt-10">
        <h2 className="mb-4">Why choose us</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {WHY_US.map(([title, text]) => (
            <div key={title} className="card border-t-4 border-t-accent-500">
              <h3>{title}</h3>
              <p className="m-0 text-sm text-muted">{text}</p>
            </div>
          ))}
        </div>
      </section>

      {BUSINESS.gallery.length > 0 && (
        <section className="container-page mt-10">
          <h2 className="mb-4">Completed projects</h2>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {BUSINESS.gallery.map((item) => (
              <figure key={item.image} className="m-0">
                <img
                  src={item.image}
                  alt={item.title}
                  loading="lazy"
                  className="aspect-square w-full rounded-card object-cover"
                />
                <figcaption className="mt-1 text-sm">{item.title}</figcaption>
              </figure>
            ))}
          </div>
        </section>
      )}

      {BUSINESS.testimonials.length > 0 && (
        <section className="container-page mt-10">
          <h2 className="mb-4">What customers say</h2>
          <div className="grid-cards">
            {BUSINESS.testimonials.map((item) => (
              <blockquote key={item.name} className="card m-0">
                <p className="m-0">“{item.text}”</p>
                <footer className="text-sm text-muted">{item.name}</footer>
              </blockquote>
            ))}
          </div>
        </section>
      )}

      <section className="container-page mt-10">
        <div className="card items-center bg-accent-100 text-center">
          <h2>Have something in mind?</h2>
          <p className="m-0">
            Send your sizes and photos. We prepare the quotation.
          </p>
          <Link to="/request" className="btn btn-primary">
            Request quotation
          </Link>
        </div>
      </section>
    </>
  )
}
