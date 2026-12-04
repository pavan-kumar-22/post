import { getLanguage } from './store.js'

// The app puts its dictionary here (see ecomService/src/main.jsx). Keeping it
// out of this file means a changed translation is never stale in development.
const dictionary = () => globalThis.__TE ?? {}

/** Properties that hold words a person reads. */
const WORDS = [
  'placeholder',
  'aria-label',
  'title',
  'label',
  'button',
  'hint',
  'text',
  'alt',
]
/** Elements whose text is not for reading. */
const SKIP = new Set(['script', 'style', 'code', 'pre', 'textarea'])

/** Telugu for a piece of text, keeping the spaces around it. */
export function translateText(text) {
  if (getLanguage() !== 'te') return text
  const [, before, core, after] = text.match(/^(\s*)([\s\S]*?)(\s*)$/)
  const hit = dictionary()[core.replace(/\s+/g, ' ')]
  return hit === undefined ? text : before + hit + after
}

/** Text with numbers or names put in: tr('Pay {0} online', amount). */
export function tr(template, ...values) {
  const text =
    getLanguage() === 'te' ? (dictionary()[template] ?? template) : template
  return text.replace(/\{(\d)\}/g, (_, index) => values[index] ?? '')
}

const change = (value) =>
  typeof value === 'string' ? translateText(value) : value

/** Used by the JSX runtime: returns the properties with words translated. */
export function translateProps(type, props) {
  if (getLanguage() !== 'te' || (typeof type === 'string' && SKIP.has(type))) {
    return props
  }
  let result = props
  const set = (name, value) => {
    if (value === props[name]) return
    if (result === props) result = { ...props }
    result[name] = value
  }
  for (const name of WORDS) if (name in props) set(name, change(props[name]))
  const { children } = props
  if (typeof children === 'string') set('children', translateText(children))
  else if (
    Array.isArray(children) &&
    children.some((c) => typeof c === 'string')
  ) {
    set('children', children.map(change))
  }
  return result
}
