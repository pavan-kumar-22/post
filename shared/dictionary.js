import AUTO from './te-auto.json'
import { TE } from './te.js'
import { TE_ADMIN } from './te-admin.js'

/**
 * Every Telugu word the websites know. Words written by hand win over the ones
 * Google translated (te-auto.json, made by `npm run translate`), so a wrong
 * translation can be fixed by writing the right one in te.js or te-admin.js.
 */
export const DICTIONARY = { ...AUTO, ...TE_ADMIN, ...TE }
