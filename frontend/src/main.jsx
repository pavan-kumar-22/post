import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { DICTIONARY } from '@shared/dictionary.js'
import Root from './Root.jsx'
import './index.css'

// The words the translation layer can swap in.
globalThis.__TE = DICTIONARY

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <Root />
  </StrictMode>,
)
