import React, { createContext, useState, useContext, useEffect, useRef, useCallback } from "react";
import { base44 } from "@/api/base44Client";

import { createSessionChecks, isSignedOutError } from "./authRecovery";

export const AuthContext = createContext();

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isLoadingAuth, setIsLoadingAuth] = useState(true);
  const [isLoadingPublicSettings, setIsLoadingPublicSettings] = useState(true);
  const [authError, setAuthError] = useState(null);
  const [appPublicSettings, setAppPublicSettings] = useState({
    id: "necalcul8r",
    public_settings: { auth_required: true },
  });

  const checks = useRef(null);
  const acceptLogin = useCallback((currentUser) => {
    checks.current?.invalidate();
    setUser(currentUser);
    setIsAuthenticated(Boolean(currentUser));
    setAuthError(null);
    setIsLoadingAuth(false);
    setIsLoadingPublicSettings(false);
  }, []);

  if (!checks.current) {
    checks.current = createSessionChecks({
      readUser: () => base44.auth.me(),
      onSuccess: (currentUser) => {
        setUser(currentUser);
        setIsAuthenticated(Boolean(currentUser));
        setAuthError(null);
      },
      onFailure: (error) => {
        setUser(null);
        setIsAuthenticated(false);
        // Only a definitive ended/missing session should redirect to sign-in.
        setAuthError(isSignedOutError(error) ? null : error);
      },
      onSettled: () => setIsLoadingAuth(false),
    });
  }

  const checkAppState = useCallback(() => {
    setIsLoadingPublicSettings(false);
    return checks.current.check();
  }, []);

  useEffect(() => {
    void checkAppState();
    return () => checks.current.invalidate();
  }, [checkAppState]);

  const logout = (shouldRedirect = true) => {
    checks.current.invalidate();
    setAuthError(null);
    setUser(null);
    setIsAuthenticated(false);
    setIsLoadingAuth(false);
    if (shouldRedirect) {
      base44.auth.logout("/landing");
    } else {
      base44.auth.setToken(null);
    }
  };

  const navigateToLogin = () => {
    base44.auth.redirectToLogin();
  };

  useEffect(() => {
    const refreshOnResume = () => {
      if (document.visibilityState && document.visibilityState !== "visible") return;
      void checkAppState();
    };
    window.addEventListener("focus", refreshOnResume);
    document.addEventListener("visibilitychange", refreshOnResume);
    return () => {
      window.removeEventListener("focus", refreshOnResume);
      document.removeEventListener("visibilitychange", refreshOnResume);
    };
  }, [checkAppState]);

  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthenticated,
        isLoadingAuth,
        isLoadingPublicSettings,
        authError,
        appPublicSettings,
        logout,
        navigateToLogin,
        checkAppState,
        acceptLogin,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
};
