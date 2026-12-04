import StaffPage from '../../frontend/src/platform/StaffPage.jsx'
import './App.css'

function App() {
  const path = window.location.pathname
  const [, , id] = path.split('/')

  return (
    <div className="workspace-app field-app">
      <header className="workspace-header">
        <a className="workspace-brand" href="/">
          <span className="workspace-mark">F</span>
          <span><strong>Field work</strong><small>Visits · jobs · progress</small></span>
        </a>
        <span className="role-chip">Field staff</span>
      </header>
      <main className="workspace-main">
        <div className="workspace-intro">
          <p className="eyebrow">YOUR WORKDAY</p>
          <h1>My assigned jobs</h1>
          <p>Open a visit to review customer details, record measurements, and update progress.</p>
        </div>
        <StaffPage id={id} />
      </main>
    </div>
  )
}

export default App
