import { Route, Routes } from 'react-router-dom'
import Layout from './Layout.jsx'
import DesignPage from './pages/Designs.jsx'
import Home from './pages/Home.jsx'
import { About, Contact, NotFound } from './pages/Info.jsx'
import MyRequests from './pages/MyRequests.jsx'
import RequestDetail from './pages/RequestDetail.jsx'
import RequestForm from './pages/RequestForm.jsx'
import { ServiceDetail, Services } from './pages/Services.jsx'

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Home />} />
        <Route path="services" element={<Services />} />
        <Route path="services/:slug" element={<ServiceDetail />} />
        <Route path="designs/:id" element={<DesignPage />} />
        <Route path="about" element={<About />} />
        <Route path="contact" element={<Contact />} />
        <Route path="request" element={<RequestForm />} />
        <Route path="requests" element={<MyRequests />} />
        <Route path="requests/:id" element={<RequestDetail />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  )
}
