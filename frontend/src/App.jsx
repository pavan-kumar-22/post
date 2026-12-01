import './App.css'
import CheckoutForm from './CheckoutForm.jsx'
import Email from './Email.jsx'
import Maps from './Maps.jsx'
import Notifications from './Notifications.jsx'
import PaymentStatus from './PaymentStatus.jsx'
import AdminPage from './platform/AdminPage.jsx'
import CustomerJobs from './platform/CustomerJobs.jsx'
import OrdersPage from './platform/OrdersPage.jsx'
import SellerPage from './platform/SellerPage.jsx'
import ServicesPage from './platform/ServicesPage.jsx'
import StaffPage from './platform/StaffPage.jsx'
import StorePage from './platform/StorePage.jsx'
import QuickTest from './QuickTest.jsx'
import Shipping from './Shipping.jsx'
import Sms from './Sms.jsx'
import UberDelivery from './UberDelivery.jsx'
import Upload from './Upload.jsx'
import Whatsapp from './Whatsapp.jsx'

function Page() {
  const path = window.location.pathname
  // Pages of the business: /services, /services/:id, /staff/:id, /admin/jobs/:id
  const [, section, first, second] = path.split('/')
  if (section === 'services') {
    return first ? <CustomerJobs id={first} /> : <ServicesPage />
  }
  if (section === 'my-jobs') return <CustomerJobs />
  if (section === 'shop') return <StorePage />
  if (section === 'orders') return <OrdersPage id={first} />
  if (section === 'seller') return <SellerPage />
  if (section === 'staff') return <StaffPage id={first} />
  if (section === 'admin') {
    return <AdminPage id={first === 'jobs' ? second : undefined} />
  }
  if (window.location.pathname === '/notifications') return <Notifications />
  if (window.location.pathname === '/test') return <QuickTest />
  if (window.location.pathname === '/shipping') return <Shipping />
  if (window.location.pathname === '/upload') return <Upload />
  if (window.location.pathname === '/maps') return <Maps />
  if (window.location.pathname === '/delivery') return <UberDelivery />
  if (window.location.pathname === '/whatsapp') return <Whatsapp />
  if (window.location.pathname === '/sms') return <Sms />
  if (window.location.pathname === '/email') return <Email />
  // Cashfree redirects back here with ?order_id=...
  const orderId = new URLSearchParams(window.location.search).get('order_id')
  return orderId ? <PaymentStatus orderId={orderId} /> : <CheckoutForm />
}

function App() {
  return (
    <>
      <nav>
        <a href="/shop">Shop</a>
        <a href="/orders">My orders</a>
        <a href="/services">Services</a>
        <a href="/my-jobs">My jobs</a>
        <a href="/seller">My shop</a>
        <a href="/staff">Staff</a>
        <a href="/admin">Admin</a>
        <span className="divider">Tests:</span>
        <a href="/">Checkout</a>
        <a href="/notifications">Notifications</a>
        <a href="/shipping">Shipping</a>
        <a href="/upload">Upload</a>
        <a href="/maps">Maps</a>
        <a href="/delivery">Uber Direct</a>
        <a href="/whatsapp">WhatsApp</a>
        <a href="/sms">SMS</a>
        <a href="/email">Email</a>
        <a href="/test">Quick test</a>
      </nav>
      <main>
        <Page />
      </main>
    </>
  )
}

export default App
