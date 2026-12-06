import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext.jsx';
import { GuestRoute, ProtectedRoute } from './components/ProtectedRoute.jsx';
import { DashboardLayout } from './layouts/DashboardLayout.jsx';
import { DashboardPage } from './pages/DashboardPage.jsx';
import { WebsitesPage } from './pages/WebsitesPage.jsx';
import { WebsiteDetailsPage } from './pages/WebsiteDetailsPage.jsx';
import { IncidentsPage } from './pages/IncidentsPage.jsx';
import { IncidentDetailsPage } from './pages/IncidentDetailsPage.jsx';
import { AnalyticsPage } from './pages/AnalyticsPage.jsx';
import { StatusPagesPage } from './pages/StatusPagesPage.jsx';
import { PublicStatusPage } from './pages/PublicStatusPage.jsx';
import { AdvancedMonitoringPage } from './pages/AdvancedMonitoringPage.jsx';
import { SettingsPage } from './pages/SettingsPage.jsx';
import { LoginPage } from './pages/LoginPage.jsx';
import { RegisterPage } from './pages/RegisterPage.jsx';
import { ForgotPasswordPage } from './pages/ForgotPasswordPage.jsx';

export function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/status/:slug" element={<PublicStatusPage />} />

          <Route element={<GuestRoute />}>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          </Route>

          <Route element={<ProtectedRoute />}>
            <Route element={<DashboardLayout />}>
              <Route index element={<DashboardPage />} />
              <Route path="websites" element={<WebsitesPage />} />
              <Route path="websites/:id" element={<WebsiteDetailsPage />} />
              <Route path="advanced-monitoring" element={<AdvancedMonitoringPage />} />
              <Route path="incidents" element={<IncidentsPage />} />
              <Route path="incidents/:id" element={<IncidentDetailsPage />} />
              <Route path="analytics" element={<AnalyticsPage />} />
              <Route path="status-pages" element={<StatusPagesPage />} />
              <Route path="settings" element={<SettingsPage />} />
            </Route>
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
