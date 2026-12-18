import React, { Suspense, lazy, useEffect, useRef, useState } from "react";
import { Toaster } from "@/components/ui/toaster"
import { QueryClientProvider } from '@tanstack/react-query'
import { queryClientInstance } from '@/lib/query-client'
import { BrowserRouter as Router, Route, Routes, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import Login from '@/pages/Login';
import Register from '@/pages/Register';
import ForgotPassword from '@/pages/ForgotPassword';
import ResetPassword from '@/pages/ResetPassword';
import FromBuildr from '@/pages/FromBuildr';
import PageNotFound from './lib/PageNotFound';
import { AuthProvider, useAuth } from '@/lib/AuthContext';
import { NECYearProvider } from '@/context/NECYearContext';
import { ThemeProvider } from '@/context/ThemeContext';
import UserNotRegisteredError from '@/components/UserNotRegisteredError';
import { lazyRetry } from '@/lib/lazyRetry';

import AppLayout from '@/components/layout/AppLayout';

const HeaderLayoutPreview = import.meta.env.DEV
  ? lazy(() => import("@/dev/HeaderLayoutPreview"))
  : null;
import ProtectedRoute from '@/components/ProtectedRoute';
import AdminRoute from '@/components/AdminRoute';
import { useTrialStatus } from '@/hooks/useTrialStatus';
import TrialExpiredScreen from '@/components/TrialExpiredScreen';
import UpdateAvailablePrompt from '@/components/UpdateAvailablePrompt';
import InstallAppPrompt from '@/components/InstallAppPrompt';
import { refreshApp } from '@/lib/pwa';

// Lazy-loaded route components
const NECCalculator = lazy(lazyRetry(() => import('@/pages/NECCalculator'), 'NECCalculator'));
const NECTables = lazy(lazyRetry(() => import('@/pages/NECTables'), 'NECTables'));
const History = lazy(lazyRetry(() => import('@/pages/History'), 'History'));
const Projects = lazy(lazyRetry(() => import('@/pages/Projects'), 'Projects'));
const NewAnalysis = lazy(lazyRetry(() => import('@/pages/NewAnalysis'), 'NewAnalysis'));
const Results = lazy(lazyRetry(() => import('@/pages/Results'), 'Results'));
const UserManagement = lazy(lazyRetry(() => import('@/pages/UserManagement'), 'UserManagement'));
const DeveloperAudit = lazy(lazyRetry(() => import('@/pages/DeveloperAudit'), 'DeveloperAudit'));
const DiscrepancyReports = lazy(lazyRetry(() => import('@/pages/admin/DiscrepancyReports'), 'DiscrepancyReports'));
const NECCoverageReport = lazy(lazyRetry(() => import('@/pages/NECCoverageReport'), 'NECCoverageReport'));
const CodebookMatrix = lazy(lazyRetry(() => import('@/pages/admin/CodebookMatrix'), 'CodebookMatrix'));
const CalculatorVerification = lazy(lazyRetry(() => import('@/pages/admin/CalculatorVerification'), 'CalculatorVerification'));
const CalculatorTierManager = lazy(lazyRetry(() => import('@/pages/admin/CalculatorTierManager'), 'CalculatorTierManager'));
const RevenueDashboard = lazy(lazyRetry(() => import('@/pages/admin/RevenueDashboard'), 'RevenueDashboard'));
const PwaAnalytics = lazy(lazyRetry(() => import('@/pages/admin/PwaAnalytics'), 'PwaAnalytics'));
const CursorAgent = lazy(lazyRetry(() => import('@/pages/admin/CursorAgent'), 'CursorAgent'));
const Landing = lazy(lazyRetry(() => import('@/pages/Landing'), 'Landing'));
const Profile = lazy(lazyRetry(() => import('@/pages/Profile'), 'Profile'));
const Purchase = lazy(lazyRetry(() => import('@/pages/Purchase'), 'Purchase'));
const PrivacyPolicy = lazy(lazyRetry(() => import('@/pages/PrivacyPolicy'), 'PrivacyPolicy'));
const TermsOfService = lazy(lazyRetry(() => import('@/pages/TermsOfService'), 'TermsOfService'));
const EULA = lazy(lazyRetry(() => import('@/pages/EULA'), 'EULA'));

function PageLoader() {
  return (
    <div className="flex items-center justify-center py-24">
      <div className="w-8 h-8 border-4 border-slate-200 border-t-blue-600 rounded-full animate-spin" />
    </div>
  );
}

function StartupLoadingScreen() {
  const [showRecovery, setShowRecovery] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setShowRecovery(true), 5000);
    return () => window.clearTimeout(timer);
  }, []);

  const refreshAndUpdate = async () => {
    setRefreshing(true);
    await refreshApp();
  };

  return (
    <div className="fixed inset-0 flex items-center justify-center bg-background px-6">
      <div className="max-w-sm text-center space-y-4">
        <div className="w-8 h-8 border-4 border-slate-200 border-t-slate-800 rounded-full animate-spin mx-auto" />
        <div>
          <p className="text-sm font-semibold text-foreground">Loading NECalcul8r…</p>
          <p className="text-xs text-muted-foreground mt-1">
            Checking your app session and latest update.
          </p>
        </div>
        {showRecovery && (
          <div className="rounded-xl border border-border bg-card p-3 shadow-sm">
            <p className="text-xs text-muted-foreground">
              If loading is stuck, refresh the full app and install any pending update.
            </p>
            <button
              type="button"
              onClick={refreshAndUpdate}
              disabled={refreshing}
              className="mt-3 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-bold px-3 py-1.5 transition-colors"
            >
              {refreshing ? "Refreshing…" : "Refresh / Update app"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

const PUBLIC_APP_PATHS = new Set([
  "/landing",
  "/login",
  "/register",
  "/forgot-password",
  "/reset-password",
  "/privacy",
  "/terms",
  "/eula",
  "/from-buildr",
]);

export function isPublicAppPath(pathname) {
  return PUBLIC_APP_PATHS.has(pathname);
}

function useStripeCheckoutReturnSync(isAuthenticated, checkAppState) {
  const location = useLocation();
  const navigate = useNavigate();
  const syncedSessionRef = useRef(null);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const sessionId = params.get("stripe_checkout_session_id");
    if (!isAuthenticated || !sessionId || syncedSessionRef.current === sessionId) return;

    syncedSessionRef.current = sessionId;
    base44.commerce.syncStripeCheckoutSession({ sessionId })
      .then(() => checkAppState())
      .then(() => {
        params.delete("stripe_checkout_session_id");
        const search = params.toString();
        navigate(
          {
            pathname: location.pathname,
            search: search ? `?${search}` : "",
            hash: location.hash,
          },
          { replace: true }
        );
      })
      .catch((error) => {
        console.error("Stripe checkout session sync failed", error);
      });
  }, [checkAppState, isAuthenticated, location.hash, location.pathname, location.search, navigate]);
}

class AppErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error("NECalcul8r route failed to render", error, info);
  }

  refreshAndUpdate = async () => {
    await refreshApp();
  };

  render() {
    if (!this.state.error) return this.props.children;

    return (
      <div className="fixed inset-0 flex items-center justify-center bg-background px-6">
        <div className="max-w-sm rounded-2xl border border-border bg-card p-5 text-center shadow-xl">
          <p className="text-base font-bold text-foreground">NECalcul8r needs to refresh</p>
          <p className="text-sm text-muted-foreground mt-2">
            The app hit a loading problem. Refreshing clears old files and loads the newest version.
          </p>
          <button
            type="button"
            onClick={this.refreshAndUpdate}
            className="mt-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold px-4 py-2 transition-colors"
          >
            Refresh / Update app
          </button>
        </div>
      </div>
    );
  }
}

const AuthenticatedApp = () => {
  const { isLoadingAuth, isLoadingPublicSettings, authError, navigateToLogin, user, isAuthenticated, checkAppState } = useAuth();
  const location = useLocation();
  const trialStatus = useTrialStatus(user);
  useStripeCheckoutReturnSync(isAuthenticated, checkAppState);

  if (import.meta.env.DEV && HeaderLayoutPreview && new URLSearchParams(location.search).has("headerPreview")) {
    return (
      <Suspense fallback={<PageLoader />}>
        <HeaderLayoutPreview />
      </Suspense>
    );
  }

  if (!isPublicAppPath(location.pathname) && (isLoadingPublicSettings || isLoadingAuth)) {
    return <StartupLoadingScreen />;
  }

  if (authError?.type === 'user_not_registered') {
    return <UserNotRegisteredError />;
  }

  // Block access if trial expired or disabled (admins are always allowed)
  if (!trialStatus.canAccess && trialStatus.status !== 'unknown' && location.pathname !== "/purchase") {
    return <TrialExpiredScreen user={user} status={trialStatus.status} blockReason={trialStatus.blockReason} />;
  }

  return (
    <Suspense fallback={<PageLoader />}>
      <Routes>
        <Route path="/landing" element={<Landing />} />
        <Route path="/privacy" element={<PrivacyPolicy />} />
        <Route path="/terms" element={<TermsOfService />} />
        <Route path="/eula" element={<EULA />} />
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/from-buildr" element={<FromBuildr />} />
        <Route element={<ProtectedRoute unauthenticatedElement={<Navigate to="/landing" replace />} />}>
          <Route element={<AppLayout trialStatus={trialStatus} />}>
            <Route path="/" element={<NECCalculator />} />
            <Route path="/calculator/:calcId" element={<NECCalculator />} />
            <Route path="/nec-tables" element={<NECTables />} />
            <Route path="/projects" element={<Projects />} />
            <Route path="/history" element={<History />} />
            <Route path="/new-analysis" element={<NewAnalysis />} />
            <Route path="/results" element={<Results />} />
            <Route path="/profile" element={<Profile />} />
            <Route path="/purchase" element={<Purchase />} />
            <Route path="/accuracy-assistant" element={<CursorAgent />} />
            <Route path="/admin/cursor-agent" element={<CursorAgent />} />
            <Route element={<AdminRoute allowOrgOwner />}>
              <Route path="/admin/users" element={<UserManagement />} />
            </Route>
            <Route element={<AdminRoute />}>
              <Route path="/admin/audit" element={<DeveloperAudit />} />
              <Route path="/admin/reports" element={<DiscrepancyReports />} />
              <Route path="/admin/coverage" element={<NECCoverageReport />} />
              <Route path="/admin/codebook" element={<CodebookMatrix />} />
              <Route path="/admin/verification" element={<CalculatorVerification />} />
              <Route path="/admin/calculator-tiers" element={<CalculatorTierManager />} />
              <Route path="/admin/revenue" element={<RevenueDashboard />} />
              <Route path="/admin/pwa-analytics" element={<PwaAnalytics />} />
            </Route>
          </Route>
        </Route>
        <Route path="*" element={<PageNotFound />} />
      </Routes>
    </Suspense>
  );
};

function App() {
  return (
    <AuthProvider>
      <NECYearProvider>
        <ThemeProvider>
        <QueryClientProvider client={queryClientInstance}>
          <Router>
            <AppErrorBoundary>
              <AuthenticatedApp />
            </AppErrorBoundary>
            <UpdateAvailablePrompt />
            <InstallAppPrompt />
          </Router>
          <Toaster />
        </QueryClientProvider>
        </ThemeProvider>
      </NECYearProvider>
    </AuthProvider>
  )
}

export default App