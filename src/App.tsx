import { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { PosProvider, usePos } from './context/PosContext';
import { Navbar } from './components/layout/Navbar';
import { Sidebar } from './components/layout/Sidebar';
import { ToastContainer } from './components/common/ToastContainer';
import { LoginPage } from './pages/LoginPage';
const DashboardPage = lazy(() => import('./pages/DashboardPage').then(module => ({default: module.DashboardPage})));
import { PosPage } from './pages/PosPage';
const OrdersPage = lazy(() => import('./pages/OrdersPage').then(module => ({default: module.OrdersPage})));
const MenuPage = lazy(() => import('./pages/MenuPage').then(module => ({default: module.MenuPage})));
const ReportsPage = lazy(() => import('./pages/ReportsPage').then(module => ({default: module.ReportsPage})));
import { usePreferences } from './utils/preferences';
const SettingsPage = lazy(() => import('./pages/SettingsPage').then(module => ({default: module.SettingsPage})));

function AppContent() {
  const { isAuthenticated, currentUser } = usePos();
  const preferences = usePreferences();
  if (!isAuthenticated) return <><LoginPage /><ToastContainer /></>;

  const admin = currentUser.role === 'admin';
  const management = currentUser.role !== 'cashier';
  const denied = <Navigate to="/pos" replace />;

  return (
    <div className="workspace-shell" data-compact={preferences.compact}>
      <Navbar />
      <div className="workspace-body">
        <Sidebar />
        <main className="workspace-content">
          <Suspense fallback={<p className="p-4 text-sm text-slate-600" role="status">Loading page...</p>}>
          <Routes>
            <Route path="/" element={<DashboardPage />} />
            <Route path="/pos" element={<PosPage />} />
            <Route path="/orders" element={<OrdersPage />} />
            <Route path="/menu" element={management ? <MenuPage /> : denied} />
            <Route path="/reports" element={management ? <ReportsPage /> : denied} />
            <Route path="/staff" element={admin ? <SettingsPage key="staff" initialTab="users" /> : denied} />
            <Route path="/settings" element={admin ? <SettingsPage key="settings" /> : denied} />
            <Route path="*" element={<Navigate to={management ? '/' : '/pos'} replace />} />
          </Routes>
          </Suspense>
        </main>
      </div>
      <ToastContainer />
    </div>
  );
}

export function App() {
  return <PosProvider><BrowserRouter><AppContent /></BrowserRouter></PosProvider>;
}

export default App;
