import SellerPage from '../../frontend/src/platform/SellerPage.jsx'
import './App.css'

function App() {
  return (
    <div className="workspace-app owner-app">
      <header className="workspace-header">
        <a className="workspace-brand" href="/">
          <span className="workspace-mark">S</span>
          <span><strong>Shop workspace</strong><small>Sales · orders · products</small></span>
        </a>
        <span className="role-chip">Shop owner</span>
      </header>
      <main className="workspace-main">
        <div className="workspace-intro">
          <p className="eyebrow">YOUR BUSINESS</p>
          <h1>Shop operations</h1>
          <p>Review sales, process customer orders, and manage your product catalogue.</p>
        </div>
        <SellerPage />
      </main>
    </div>
  )
}

export default App
