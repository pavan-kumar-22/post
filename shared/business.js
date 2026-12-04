/**
 * Everything about your business that the websites show. Edit this file.
 * Anything left empty is simply not shown.
 */
export const BUSINESS = {
  name: 'Fencing & Wood Works',
  headline: 'Professional Fencing & Wood Work Solutions',
  subheading:
    'Customized designs, accurate estimation and quality workmanship.',
  phone: '', // 10 digits, for example '9876543210'
  whatsapp: '', // 10 digits
  email: '',
  address: '',
  hours: '',
  /** Completed projects: { image: 'https://...', title: 'Farm fence, Guntur' } */
  gallery: [],
  /** Real customer words only: { name: '...', text: '...' } */
  testimonials: [],
}

/** The two services of this release and the choices offered for each. */
export const SERVICES = [
  {
    slug: 'fencing',
    categories: ['FENCING', 'ROOFING'],
    title: 'Fencing & Rekulu',
    titleTe: 'ఫెన్సింగ్ & రేకులు',
    summary:
      'Boundary, farm, chain-link and metal fencing, and roofing sheet (rekulu) work. New installation and repairs.',
    workTypes: [
      { name: 'Boundary fencing', category: 'FENCING' },
      { name: 'Agricultural fencing', category: 'FENCING' },
      { name: 'Chain-link fencing', category: 'FENCING' },
      { name: 'Metal fencing', category: 'FENCING' },
      { name: 'Rekulu (roofing sheet) installation', category: 'ROOFING' },
      { name: 'Custom fencing design', category: 'FENCING' },
      { name: 'Fencing or sheet repair', category: 'FENCING' },
    ],
    materials: [
      'GI chain link',
      'Barbed wire',
      'MS / iron posts',
      'Stone or cement poles',
      'Colour-coated sheets',
      'Cement sheets',
      'Not sure, please suggest',
    ],
    sizes: ['length', 'height'],
  },
  {
    slug: 'wood',
    categories: ['CARPENTRY', 'DOORS_WINDOWS', 'FURNITURE'],
    title: 'Wood Works',
    titleTe: 'చెక్క పనులు',
    summary:
      'Doors, windows, frames, wardrobes, kitchen cabinets, custom furniture and interior woodwork. New work and repairs.',
    workTypes: [
      { name: 'Wooden doors', category: 'DOORS_WINDOWS' },
      { name: 'Windows and frames', category: 'DOORS_WINDOWS' },
      { name: 'Wardrobes', category: 'FURNITURE' },
      { name: 'Kitchen cabinets', category: 'CARPENTRY' },
      { name: 'Custom furniture', category: 'FURNITURE' },
      { name: 'Interior woodwork', category: 'CARPENTRY' },
      { name: 'Woodwork repair', category: 'CARPENTRY' },
    ],
    materials: [
      'Teak wood',
      'Sal wood',
      'Neem wood',
      'Plywood',
      'MDF / particle board',
      'Not sure, please suggest',
    ],
    sizes: ['length', 'width', 'height'],
  },
]

export const WHY_US = [
  ['Measured, then priced', 'We check your site and sizes before we quote.'],
  ['Item-wise quotation', 'You see what is included before you agree.'],
  ['Pay in stages', '10% on approval, 60% before work, 30% after completion.'],
  ['Track your work', 'Photos and progress in your account.'],
]

export const STEPS = [
  ['Send your requirement', 'Choose the work, give sizes and photos.'],
  ['Site inspection', 'We visit when the work needs it.'],
  ['Quotation', 'You receive an item-wise quotation PDF.'],
  ['Approve and pay advance', 'Sign with a one-time code.'],
  ['Work and completion', 'We build, you follow progress, we hand over.'],
]
