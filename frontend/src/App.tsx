import React, { Suspense, lazy } from 'react';
import {
  BrowserRouter as Router,
  Routes,
  Route,
  Navigate,
  Link,
} from 'react-router-dom';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { AuthLayout } from './components/auth/AuthLayout';
import { LoginForm } from './components/auth/LoginForm';
import { RegisterForm } from './components/auth/RegisterForm';
import { ScrollManager } from './components/layout/ScrollManager';
import { useFreshData } from '@/lib/freshData';
import { Toaster } from '@/components/ui/sonner';

// Each page is its own chunk, so a first load pays for the shell and one page,
// not the whole product. The Suspense fallback below covers those chunks; the
// route guards keep their own fallback while the session is being read.
const PAGES = {
  '/overview': lazy(() => import('./pages/Overview')),
  '/transactions': lazy(() => import('./pages/Transactions')),
  '/budgets': lazy(() => import('./pages/Budgets')),
  '/recurring': lazy(() => import('./pages/Recurring')),
  '/rules': lazy(() => import('./pages/Rules')),
  '/insights': lazy(() => import('./pages/Insights')),
  '/net-worth': lazy(() => import('./pages/NetWorth')),
  '/connections': lazy(() => import('./pages/Connections')),
  '/settings': lazy(() => import('./pages/Settings')),
  '/close/:month': lazy(() => import('./pages/CloseMonth')),
};

const LoadingSpinner: React.FC = () => (
  <div className="flex h-dvh items-center justify-center bg-canvas" role="status">
    <span className="text-sm text-muted-foreground">Loading…</span>
  </div>
);

// Route guards
const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const { user, loading } = useAuth();
  if (loading) return <LoadingSpinner />;
  return user ? <>{children}</> : <Navigate to="/login" replace />;
};

const PublicRoute: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const { user, loading } = useAuth();
  if (loading) return <LoadingSpinner />;
  return user ? <Navigate to="/overview" replace /> : <>{children}</>;
};

const KeepFresh: React.FC = () => {
  useFreshData(Boolean(useAuth().user));
  return null;
};

// Main App
const App: React.FC = () => {
  return (
    <AuthProvider>
        <KeepFresh />
        <Router>
          <ScrollManager />
          <Suspense fallback={<LoadingSpinner />}>
            <Routes>
              {/* Login */}
              <Route
                path="/login"
                element={
                  <PublicRoute>
                    <AuthLayout
                      title="Sign in"
                      footer={<>New to this server? <Link to="/register" className="font-semibold text-primary underline-offset-4 hover:underline">Create an account</Link></>}
                    >
                      <LoginForm />
                    </AuthLayout>
                  </PublicRoute>
                }
              />

              {/* Register */}
              <Route
                path="/register"
                element={
                  <PublicRoute>
                    <AuthLayout
                      title="Create your account"
                      footer={<>Already have an account? <Link to="/login" className="font-semibold text-primary underline-offset-4 hover:underline">Sign in</Link></>}
                    >
                      <RegisterForm />
                    </AuthLayout>
                  </PublicRoute>
                }
              />

              {Object.entries(PAGES).map(([path, Page]) => (
                <Route key={path} path={path} element={<ProtectedRoute><Page /></ProtectedRoute>} />
              ))}

              {/* Legacy redirects */}
              <Route path="/dashboard" element={<Navigate to="/overview" replace />} />
              <Route path="/reports" element={<Navigate to="/insights" replace />} />
              <Route path="/analytics" element={<Navigate to="/insights" replace />} />
              <Route path="/budget" element={<Navigate to="/budgets" replace />} />

              {/* Default redirect */}
              <Route path="/" element={<Navigate to="/overview" replace />} />
            </Routes>
          </Suspense>
        </Router>
        {/* On a phone a toast stops above the tab bar. */}
        <Toaster position="bottom-right" mobileOffset={{ bottom: 'calc(env(safe-area-inset-bottom) + 76px)' }} />
    </AuthProvider>
  );
};

export default App;
