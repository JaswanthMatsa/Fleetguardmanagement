import { lazy } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { DashboardLayout } from './layouts/DashboardLayout';
import { ProtectedRoute } from './components/ProtectedRoute';
import { Login } from './pages/Login';
import { Welcome } from './pages/Welcome';
import { Signup } from './pages/Signup';
import { SEES_FLEET, SEES_ROAD } from './lib/roles';

const Dashboard = lazy(() => import('./pages/Dashboard'));
const LiveTracking = lazy(() => import('./pages/LiveTracking'));
const VehicleCheck = lazy(() => import('./pages/VehicleCheck'));
const Research = lazy(() => import('./pages/Research'));
const Copilot = lazy(() => import('./pages/Copilot'));
const ScenarioSimulator = lazy(() => import('./pages/ScenarioSimulator'));
const Vehicles = lazy(() => import('./pages/Vehicles'));
const TripHistory = lazy(() => import('./pages/TripHistory'));
const TripPlanner = lazy(() => import('./pages/TripPlanner'));
const Drivers = lazy(() => import('./pages/Drivers'));
const Incidents = lazy(() => import('./pages/Incidents'));
const Settings = lazy(() => import('./pages/Settings'));
const Cab = lazy(() => import('./pages/Cab'));

const App = () => (
  <BrowserRouter>
    <Routes>
      <Route path="/welcome" element={<Welcome />} />
      <Route path="/signup" element={<Signup />} />
      <Route path="/login" element={<Login />} />
      <Route element={<ProtectedRoute><DashboardLayout /></ProtectedRoute>}>
        <Route path="/" element={<ProtectedRoute roles={SEES_ROAD}><Dashboard /></ProtectedRoute>} />
        <Route path="/tracking" element={<ProtectedRoute roles={SEES_ROAD}><LiveTracking /></ProtectedRoute>} />
        <Route path="/check" element={<ProtectedRoute roles={SEES_FLEET}><VehicleCheck /></ProtectedRoute>} />
        <Route path="/research" element={<ProtectedRoute roles={SEES_FLEET}><Research /></ProtectedRoute>} />
        <Route path="/diagnostics" element={<Navigate to="/check" replace />} />
        <Route path="/risk" element={<Navigate to="/check" replace />} />
        <Route path="/copilot" element={<ProtectedRoute roles={SEES_FLEET}><Copilot /></ProtectedRoute>} />
        <Route path="/simulator" element={<ProtectedRoute roles={SEES_ROAD}><ScenarioSimulator /></ProtectedRoute>} />
        <Route path="/vehicles" element={<ProtectedRoute roles={SEES_FLEET}><Vehicles /></ProtectedRoute>} />
        <Route path="/drivers" element={<ProtectedRoute roles={SEES_FLEET}><Drivers /></ProtectedRoute>} />
        <Route path="/trips" element={<ProtectedRoute roles={[...SEES_ROAD, 'DRIVER']}><TripHistory /></ProtectedRoute>} />
        <Route path="/trips/plan" element={<ProtectedRoute roles={[...SEES_ROAD, 'DRIVER']}><TripPlanner /></ProtectedRoute>} />
        <Route path="/incidents" element={<ProtectedRoute roles={SEES_ROAD}><Incidents /></ProtectedRoute>} />
        <Route path="/settings" element={<ProtectedRoute roles={SEES_FLEET}><Settings /></ProtectedRoute>} />
        <Route path="/cab" element={<ProtectedRoute roles={['DRIVER']}><Cab /></ProtectedRoute>} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  </BrowserRouter>
);

export default App;
