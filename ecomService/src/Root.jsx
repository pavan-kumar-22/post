import { BrowserRouter } from 'react-router-dom'
import { useLanguage } from '@shared/i18n/store.js'
import App from './App.jsx'

/** Changing the language builds the screens again, so all words change. */
export default function Root() {
  const language = useLanguage()
  return (
    <BrowserRouter key={language}>
      <App />
    </BrowserRouter>
  )
}
