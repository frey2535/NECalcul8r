import React from "react";
import { AuthContext } from "@/lib/AuthContext";
import AppLayout from "@/components/layout/AppLayout";

const previewUser = {
  id: "header-preview",
  email: "preview@test.local",
  full_name: "Header Preview",
  is_platform_admin: true,
  org_role: "owner",
  access_status: "active",
  access_type: "owner_full_access",
  plan_key: "individual_36_plus",
};

/**
 * Dev-only layout with a platform-admin user so the header can be checked
 * at typical desktop widths without signing in.
 */
export default function HeaderLayoutPreview() {
  return (
    <AuthContext.Provider
      value={{
        user: previewUser,
        isAuthenticated: true,
        isLoadingAuth: false,
        isLoadingPublicSettings: false,
        authError: null,
        appPublicSettings: { id: "necalcul8r", public_settings: { auth_required: false } },
        logout: () => {},
        navigateToLogin: () => {},
        checkAppState: async () => {},
      }}
    >
      <AppLayout />
    </AuthContext.Provider>
  );
}
