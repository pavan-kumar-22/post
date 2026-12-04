/** Groups of statuses used by the dashboard and the request list. */
export const GROUPS = {
  new: { label: 'New requests', statuses: ['NEW', 'LEAD_SENT'] },
  review: {
    label: 'Under review',
    statuses: ['ASSIGNED', 'MEASURED', 'QUOTE_DRAFT'],
  },
  quoted: { label: 'Awaiting approval', statuses: ['QUOTED'] },
  confirmed: {
    label: 'Confirmed orders',
    statuses: ['APPROVED', 'ADVANCE_PAID'],
  },
  active: { label: 'Work going on', statuses: ['IN_PROGRESS', 'WORK_DONE'] },
  done: { label: 'Completed', statuses: ['COMPLETED', 'CLOSED'] },
}
