import { useSyncExternalStore } from 'react'

const KEY = 'language'

// One holder for the whole page. On Windows the same file can be loaded twice
// under two spellings of its path, and each copy must still see the same value.
const holder = (globalThis.__languageHolder ??= {
  language:
    typeof localStorage !== 'undefined' && localStorage.getItem(KEY) === 'te'
      ? 'te'
      : 'en',
  listeners: new Set(),
})
if (typeof document !== 'undefined') {
  document.documentElement.lang = holder.language
}

export const getLanguage = () => holder.language

export function setLanguage(next) {
  holder.language = next === 'te' ? 'te' : 'en'
  localStorage.setItem(KEY, holder.language)
  document.documentElement.lang = holder.language
  holder.listeners.forEach((listener) => listener())
}

const subscribe = (listener) => {
  holder.listeners.add(listener)
  return () => holder.listeners.delete(listener)
}

/** The language now chosen; a screen using it updates when it changes. */
export const useLanguage = () => useSyncExternalStore(subscribe, getLanguage)
