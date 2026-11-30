import './App.css'
import CheckoutForm from './CheckoutForm.jsx'
import Maps from './Maps.jsx'
import Notifications from './Notifications.jsx'
import PaymentStatus from './PaymentStatus.jsx'
import QuickTest from './QuickTest.jsx'
import Shipping from './Shipping.jsx'
import UberDelivery from './UberDelivery.jsx'
import Upload from './Upload.jsx'

function Page() {
  if (window.location.pathname === '/notifications') return <Notifications />
  if (window.location.pathname === '/test') return <QuickTest />
  if (window.location.pathname === '/shipping') return <Shipping />
  if (window.location.pathname === '/upload') return <Upload />
  if (window.location.pathname === '/maps') return <Maps />
  if (window.location.pathname === '/delivery') return <UberDelivery />
  // Cashfree redirects back here with ?order_id=...
  const orderId = new URLSearchParams(window.location.search).get('order_id')
  return orderId ? <PaymentStatus orderId={orderId} /> : <CheckoutForm />
}

function App() {
  return (
    <>
      <nav>
        <a href="/">Checkout</a>
        <a href="/notifications">Notifications</a>
        <a href="/shipping">Shipping</a>
        <a href="/upload">Upload</a>
        <a href="/maps">Maps</a>
        <a href="/delivery">Uber Direct</a>
        <a href="/test">Quick test</a>
      </nav>
      <main>
        <Page />
      </main>
    </>
  )
}

export default App
