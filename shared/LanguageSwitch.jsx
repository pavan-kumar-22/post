import { setLanguage, useLanguage } from './i18n/store.js'

/** Shows the other language: Telugu readers see "English" and the reverse. */
export default function LanguageSwitch({ className = 'btn btn-outline' }) {
  const language = useLanguage()
  return (
    <button
      type="button"
      className={className}
      lang={language === 'te' ? 'en' : 'te'}
      onClick={() => setLanguage(language === 'te' ? 'en' : 'te')}
    >
      {language === 'te' ? 'English' : 'తెలుగు'}
    </button>
  )
}
