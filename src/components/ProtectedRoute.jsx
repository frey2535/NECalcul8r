import { useState } from 'react';
import { Outlet, Link } from 'react-router-dom';
import { useAuth } from '@/lib/AuthContext';
import UserNotRegisteredError from '@/components/UserNotRegisteredError';

const DefaultFallback = () => (
  <div className="fixed inset-0 flex items-center justify-center">
    <div className="w-8 h-8 border-4 border-slate-200 border-t-slate-800 rounded-full animate-spin"></div>
  </div>
);

export default function ProtectedRoute({ fallback = <DefaultFallback />, unauthenticatedElement }) {
  const { isAuthenticated, isLoadingAuth, authError, checkAppState } = useAuth();
  const [retrying, setRetrying] = useState(false);

  if (isLoadingAuth) {
    return fallback;
  }

  if (authError) {
    if (authError.type === 'user_not_registered') {
      return <UserNotRegisteredError />;
    }
    return (
      <div className="fixed inset-0 flex items-center justify-center bg-background px-6">
        <div className="max-w-sm rounded-2xl border border-border bg-card p-5 text-center space-y-4">
          <h2 className="text-lg font-bold">Unable to verify your session</h2>
          <p className="text-sm text-muted-foreground">Your account may still be signed in. Check your connection and retry. Your account and subscription have not been changed.</p>
          <button
            type="button"
            disabled={retrying}
            className="rounded-lg bg-blue-600 text-white px-4 py-2 disabled:opacity-60"
            onClick={async () => {
              setRetrying(true);
              try { await checkAppState(); } finally { setRetrying(false); }
            }}
          >
            {retrying ? "Checking…" : "Retry connection"}
          </button>
          <Link to="/login" className="block text-sm text-primary underline">Sign in again</Link>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return unauthenticatedElement;
  }

  return <Outlet />;
}
