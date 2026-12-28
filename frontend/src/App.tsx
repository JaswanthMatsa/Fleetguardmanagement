import { lazy } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { DashboardLayout } from './layouts/DashboardLayout';
import { ProtectedRoute } from './components/ProtectedRoute';
import { Login } from './pages/Login';
import { FLEET, STAFF } from './lib/roles';

const Dashboard = lazy(() => import('./pages/Dashboard'));
const LiveTracking = lazy(() => import('./pages/LiveTracking'));
const VehicleCheck = lazy(() => import('./pages/VehicleCheck'));
const Research = lazy(() => import('./pages/Research'));
const Copilot = lazy(() => import('./pages/Copilot'));
const ScenarioSimulator = lazy(() => import('./pages/ScenarioSimulator'));
const Vehicles = lazy(() => import('./pages/Vehicles'));
const TripHistory = lazy(() => import('./pages/TripHistory'));
const Drivers = lazy(() => import('./pages/Drivers'));
const Incidents = lazy(() => import('./pages/Incidents'));
const Settings = lazy(() => import('./pages/Settings'));
const Cab = lazy(() => import('./pages/Cab'));

const App = () => (
  <BrowserRouter>
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route element={<ProtectedRoute><DashboardLayout /></ProtectedRoute>}>
        <Route path="/" element={<ProtectedRoute roles={STAFF}><Dashboard /></ProtectedRoute>} />
        <Route path="/tracking" element={<ProtectedRoute roles={STAFF}><LiveTracking /></ProtectedRoute>} />
        <Route path="/check" element={<ProtectedRoute roles={FLEET}><VehicleCheck /></ProtectedRoute>} />
        <Route path="/research" element={<ProtectedRoute roles={FLEET}><Research /></ProtectedRoute>} />
        <Route path="/diagnostics" element={<Navigate to="/check" replace />} />
        <Route path="/risk" element={<Navigate to="/check" replace />} />
        <Route path="/copilot" element={<ProtectedRoute roles={FLEET}><Copilot /></ProtectedRoute>} />
        <Route path="/simulator" element={<ProtectedRoute roles={STAFF}><ScenarioSimulator /></ProtectedRoute>} />
        <Route path="/vehicles" element={<ProtectedRoute roles={FLEET}><Vehicles /></ProtectedRoute>} />
        <Route path="/drivers" element={<ProtectedRoute roles={FLEET}><Drivers /></ProtectedRoute>} />
        <Route path="/trips" element={<ProtectedRoute roles={[...STAFF, 'DRIVER']}><TripHistory /></ProtectedRoute>} />
        <Route path="/incidents" element={<ProtectedRoute roles={STAFF}><Incidents /></ProtectedRoute>} />
        <Route path="/settings" element={<ProtectedRoute roles={STAFF}><Settings /></ProtectedRoute>} />
        <Route path="/cab" element={<ProtectedRoute roles={['DRIVER']}><Cab /></ProtectedRoute>} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  </BrowserRouter>
);

export default App;
