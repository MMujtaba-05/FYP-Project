import { lazy, Suspense } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation } from 'react-router-dom';

import RoleRoute, { FullScreenLoader } from './components/auth/RoleRoute';
import Login from './pages/Auth/Login';
import Register from './pages/Auth/Register';
import ForgotPassword from './pages/Auth/ForgotPassword';
import ResetPassword from './pages/Auth/ResetPassword';
import { AuthProvider } from './context/AuthContext';
import ApiErrorToast from './components/common/ApiErrorToast';
import ErrorBoundary from './components/common/ErrorBoundary';

import DashboardLayout from './components/layout/DashboardLayout';

// Pages are code-split: each portal's screens download only when first opened, so a citizen
// never loads the admin console (and vice versa). Login stays in the main bundle for a fast first paint.
const CitizenDashboard = lazy(() => import('./pages/Citizen/Dashboard'));
const CitizenMap = lazy(() => import('./pages/Citizen/MapView'));
const CitizenReportsList = lazy(() => import('./pages/Citizen/ReportsList'));
const ReportProblem = lazy(() => import('./pages/Citizen/ReportProblem'));
const TrackReport = lazy(() => import('./pages/Citizen/TrackReport'));

const WorkerDashboard = lazy(() => import('./pages/Worker/Dashboard'));
const WorkerTasks = lazy(() => import('./pages/Worker/TaskList'));
const WorkerAction = lazy(() => import('./pages/Worker/ActionView'));
const WorkerMap = lazy(() => import('./pages/Worker/MapView'));

const AdminDashboard = lazy(() => import('./pages/Admin/Dashboard'));
const AdminAudit = lazy(() => import('./pages/Admin/ReportsAudit'));
const AdminWorkers = lazy(() => import('./pages/Admin/WorkerManagement'));
const AdminApprovals = lazy(() => import('./pages/Admin/WorkerApproval'));
const AdminAssignments = lazy(() => import('./pages/Admin/AssignmentConsole'));
const AdminMap = lazy(() => import('./pages/Admin/MapView'));
const SupportInbox = lazy(() => import('./pages/Admin/SupportInbox'));

const Settings = lazy(() => import('./pages/Settings'));
const SupportCenter = lazy(() => import('./pages/Public/SupportCenter'));
const ContactCityHall = lazy(() => import('./pages/Public/ContactCityHall'));
const PrivacyPolicy = lazy(() => import('./pages/Public/LegalPages').then((m) => ({ default: m.PrivacyPolicy })));
const TermsOfUse = lazy(() => import('./pages/Public/LegalPages').then((m) => ({ default: m.TermsOfUse })));
const NotFound = lazy(() => import('./pages/NotFound'));

// Main Application Component - Ye routing and roles-based dashboard layout manage karta hai
// Resets the error screen whenever the user navigates to another page
function RoutedErrorBoundary({ children }) {
  const { pathname } = useLocation();
  return <ErrorBoundary resetKey={pathname}>{children}</ErrorBoundary>;
}

function App() {
  return (
    <AuthProvider>
    <Router>
      <ApiErrorToast />
      <RoutedErrorBoundary>
      <Suspense fallback={<FullScreenLoader />}>
      <Routes>
        {/* Default route login screen par redirect karta hai */}
        <Route path="/" element={<Navigate to="/login" replace />} />

        {/* Authentication routes */}
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Navigate to="/register/citizen" replace />} />
        <Route path="/register/citizen" element={<Register key="citizen" type="citizen" />} />
        <Route path="/register/worker" element={<Register key="worker" type="worker" />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password/:token" element={<ResetPassword />} />

        {/* Public information pages (signed in or out) */}
        <Route path="/support" element={<SupportCenter />} />
        <Route path="/contact" element={<ContactCityHall />} />
        <Route path="/privacy" element={<PrivacyPolicy />} />
        <Route path="/terms" element={<TermsOfUse />} />

        {/* Citizen routes - layout provides sidebar nav and notification bell */}
        <Route
          path="/citizen"
          element={
            <RoleRoute allowedRole="citizen">
              <DashboardLayout role="citizen" />
            </RoleRoute>
          }
        >
          <Route index element={<CitizenDashboard />} />
          <Route path="map" element={<CitizenMap />} />
          <Route path="reports" element={<CitizenReportsList />} />
          <Route path="report" element={<ReportProblem />} />
          <Route path="track" element={<TrackReport />} />
        </Route>

        {/* Worker routes */}
        <Route
          path="/worker"
          element={
            <RoleRoute allowedRole="worker">
              <DashboardLayout role="worker" />
            </RoleRoute>
          }
        >
          <Route index element={<WorkerDashboard />} />
          <Route path="tasks" element={<WorkerTasks />} />
          <Route path="action" element={<WorkerAction />} />
          <Route path="map" element={<WorkerMap />} />
        </Route>

        {/* Admin routes */}
        <Route
          path="/admin"
          element={
            <RoleRoute allowedRole="admin">
              <DashboardLayout role="admin" />
            </RoleRoute>
          }
        >
          <Route index element={<AdminDashboard />} />
          <Route path="audit" element={<AdminAudit />} />
          <Route path="workers" element={<AdminWorkers />} />
          <Route path="approvals" element={<AdminApprovals />} />
          <Route path="assignments" element={<AdminAssignments />} />
          <Route path="map" element={<AdminMap />} />
          <Route path="support" element={<SupportInbox />} />
        </Route>

        {/* Settings routes */}
        <Route
          path="/settings"
          element={
            <RoleRoute>
              <DashboardLayout />
            </RoleRoute>
          }
        >
          <Route index element={<Settings />} />
        </Route>

        {/* 404 Catch-all route */}
        <Route path="*" element={<NotFound />} />
      </Routes>
      </Suspense>
      </RoutedErrorBoundary>
    </Router>
    </AuthProvider>
  );
}

export default App;
