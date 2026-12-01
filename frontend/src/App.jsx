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
  const [, section, first, second] = path.split('/')
  if (path === '/' || section === 'admin') {
    return <AdminPage id={first === 'jobs' ? second : undefined} />
  }
  if (section === 'services') {
    return first ? <CustomerJobs id={first} /> : <ServicesPage />
  }
  if (section === 'my-jobs') return <CustomerJobs />
  if (section === 'shop') return <StorePage />
  if (section === 'orders') return <OrdersPage id={first} />
  if (section === 'seller') return <SellerPage />
  if (section === 'staff') return <StaffPage id={first} />
  if (path === '/checkout') {
    const orderId = new URLSearchParams(window.location.search).get('order_id')
    return orderId ? <PaymentStatus orderId={orderId} /> : <CheckoutForm />
  }
  if (path === '/notifications') return <Notifications />
  if (path === '/test') return <QuickTest />
  if (path === '/shipping') return <Shipping />
  if (path === '/upload') return <Upload />
  if (path === '/maps') return <Maps />
  if (path === '/delivery') return <UberDelivery />
  if (path === '/whatsapp') return <Whatsapp />
  if (path === '/sms') return <Sms />
  if (path === '/email') return <Email />
  const orderId = new URLSearchParams(window.location.search).get('order_id')
  return orderId ? <PaymentStatus orderId={orderId} /> : <AdminPage />
}

function App() {
  return (
    <>
      <nav>
        <a href="/admin">
          <strong>Admin Control Center</strong>
        </a>
        <span className="divider">|</span>
        <a href="/shop">Preview Shop</a>
        <a href="/services">Preview Services</a>
        <a href="/seller">Preview Seller</a>
        <a href="/staff">Preview Staff</a>
        <span className="divider">Microservice Tests:</span>
        <a href="/checkout">Checkout</a>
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
