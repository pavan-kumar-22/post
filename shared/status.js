/** Where a request stands: the words shown and the colour of its badge. */
export const STATUS = {
  NEW: { label: 'Request submitted', tone: 'new', step: 0 },
  LEAD_SENT: { label: 'Under review', tone: 'new', step: 0 },
  ASSIGNED: { label: 'Inspection planned', tone: 'wait', step: 1 },
  MEASURED: { label: 'Inspection completed', tone: 'wait', step: 1 },
  QUOTE_DRAFT: { label: 'Preparing quotation', tone: 'wait', step: 2 },
  QUOTED: { label: 'Quotation ready', tone: 'good', step: 2 },
  APPROVED: { label: 'Approved', tone: 'good', step: 3 },
  ADVANCE_PAID: { label: 'Advance received', tone: 'good', step: 3 },
  IN_PROGRESS: { label: 'Work in progress', tone: 'good', step: 4 },
  WORK_DONE: { label: 'Quality check', tone: 'wait', step: 4 },
  COMPLETED: { label: 'Completed, balance due', tone: 'wait', step: 5 },
  CLOSED: { label: 'Closed', tone: 'done', step: 5 },
}

/** The work order stage, in the words of the business. */
export function workOrderStage(job) {
  if (
    !job.workOrderNo &&
    ![
      'ADVANCE_PAID',
      'IN_PROGRESS',
      'WORK_DONE',
      'COMPLETED',
      'CLOSED',
    ].includes(job.status)
  )
    return ''
  if (job.onHold) return 'On hold'
  const startPaid = job.milestones?.every(
    (m) => m.dueOn !== 'START' || m.status === 'PAID',
  )
  return (
    {
      ADVANCE_PAID: startPaid ? 'Ready to start' : 'Confirmed',
      IN_PROGRESS: 'In progress',
      WORK_DONE: 'Quality check',
      COMPLETED: 'Completed',
      CLOSED: 'Closed',
    }[job.status] ?? ''
  )
}

export const PROGRESS_STEPS = [
  'Submitted',
  'Inspection',
  'Quotation',
  'Approval',
  'Work',
  'Completed',
]

export const CATEGORY_NAMES = {
  FENCING: 'Fencing',
  ROOFING: 'Rekulu / roofing',
  CARPENTRY: 'Carpentry',
  DOORS_WINDOWS: 'Doors and windows',
  FURNITURE: 'Furniture',
  ALUMINIUM: 'Aluminium',
  OTHER: 'Other',
}

/** How a design is priced. */
export const PRICE_UNITS = {
  SQFT: 'per sq ft',
  RFT: 'per running ft',
  PIECE: 'per piece',
  FIXED: 'fixed price',
}

export const UNIT_NAMES = {
  FEET: 'feet',
  INCHES: 'inches',
  METRES: 'metres',
  SQFT: 'sq ft',
}

export const PAYMENT_NAMES = {
  ADVANCE: 'Advance',
  MILESTONE: 'Stage payment',
  FINAL: 'Final payment',
}
