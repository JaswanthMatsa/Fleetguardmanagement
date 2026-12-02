import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { DashboardLayout } from './layouts/DashboardLayout';
import { ProtectedRoute } from './components/ProtectedRoute';
import { Login } from './pages/Login';
import { Dashboard } from './pages/Dashboard';
import { Vehicles } from './pages/Vehicles';
import { LiveTracking } from './pages/LiveTracking';
import { TripHistory } from './pages/TripHistory';
import { Drivers } from './pages/Drivers';
import { Incidents } from './pages/Incidents';
import { RiskIntelligence } from './pages/RiskIntelligence';
import { ScenarioSimulator } from './pages/ScenarioSimulator';
import { Settings } from './pages/Settings';

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<Login />} />
        
        <Route path="/" element={
          <ProtectedRoute>
            <DashboardLayout />
          </ProtectedRoute>
        }>
          <Route index element={<Dashboard />} />
          <Route path="tracking" element={<LiveTracking />} />
          <Route path="risk" element={<RiskIntelligence />} />
          <Route path="simulator" element={<ScenarioSimulator />} />
          <Route path="vehicles" element={<Vehicles />} />
          <Route path="trips" element={<TripHistory />} />
          <Route path="drivers" element={<Drivers />} />
          <Route path="incidents" element={<Incidents />} />
          <Route path="settings" element={<Settings />} />
        </Route>
        
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
