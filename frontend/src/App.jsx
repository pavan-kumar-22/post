import { Navigate, Route, Routes } from 'react-router-dom'
import { SignedIn } from '@shared/ui.jsx'
import Dashboard from './admin/Dashboard.jsx'
import Layout from './admin/Layout.jsx'
import RequestDetail from './admin/RequestDetail.jsx'
import Reports from './admin/Reports.jsx'
import Requests from './admin/Requests.jsx'
import Settings from './admin/Settings.jsx'
import Team from './admin/Team.jsx'
import {
  Designs,
  EditDesign,
  MaterialPrices,
  NewDesign,
} from './admin/Designs.jsx'

export default function App() {
  return (
    <SignedIn role="ADMIN" title="Admin sign in">
      {({ user, signOut }) => (
        <Routes>
          <Route element={<Layout user={user} signOut={signOut} />}>
            <Route index element={<Dashboard />} />
            <Route path="requests" element={<Requests />} />
            <Route path="requests/:id" element={<RequestDetail />} />
            <Route path="services" element={<Designs />} />
            <Route path="services/new" element={<NewDesign />} />
            <Route path="services/:id" element={<EditDesign />} />
            <Route path="materials" element={<MaterialPrices />} />
            <Route path="reports" element={<Reports />} />
            <Route path="team" element={<Team />} />
            <Route path="settings" element={<Settings />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      )}
    </SignedIn>
  )
}
