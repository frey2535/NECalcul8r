import React, { useState, useEffect } from "react";
import { motion } from "framer-motion";
import { User, Trash2, LogOut, ShieldAlert, Users, FolderOpen, Download, ShoppingCart, CreditCard, Flag, RefreshCw, SlidersHorizontal, Bot, DollarSign } from "lucide-react";
import { Link } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { isStandaloneDisplay, refreshApp } from "@/lib/pwa";
import { isAndroidNativeApp, openGooglePlaySubscriptionManagement } from "@/lib/googlePlayBilling";
import { isIosNativeApp, openAppleAppStoreSubscriptionManagement } from "@/lib/appleAppStoreBilling";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { canUseNecAccuracyAssistant } from "@/lib/pricing";
import { openAssistantPanel } from "@/lib/assistantPanel";

const ORG_ROLE_LABELS = {
  owner: "Company Owner",
  member: "Company Member",
  individual: "Individual",
};

function getProfileBadgeLabel(user) {
  if (!user) return "user";
  if (user.is_platform_admin) return "Platform Admin";
  if (user.org_role && ORG_ROLE_LABELS[user.org_role]) {
    return ORG_ROLE_LABELS[user.org_role];
  }
  if (user.role === "admin") return "Admin";
  return user.role || "user";
}

export default function Profile() {
  const [user, setUser] = React.useState(null);
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [billingLoading, setBillingLoading] = useState(false);
  const [billingError, setBillingError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const isPlatformAdmin = Boolean(user?.is_platform_admin);
  const canManageUsers = isPlatformAdmin || user?.org_role === "owner";
  const canUseAssistant = canUseNecAccuracyAssistant(user);
  const profileBadgeLabel = getProfileBadgeLabel(user);
  const isGooglePlayBillingUser = user?.purchase_source === "google_play" || user?.access_type === "google_play";
  const isAppleBillingUser = user?.purchase_source === "apple_app_store"
    || user?.access_type === "apple_app_store"
    || user?.access_type === "app_store";
  const isAndroidNative = isAndroidNativeApp();
  const isIosNative = isIosNativeApp();
  const canManageBilling = isGooglePlayBillingUser
    || isAppleBillingUser
    || isIosNative
    || (!isAndroidNative && !isIosNative && base44.commerce?.isConfigured);
  let billingActionLabel = "Manage Billing";
  if (isGooglePlayBillingUser) billingActionLabel = "Manage Google Play Subscription";
  else if (isAppleBillingUser || isIosNative) billingActionLabel = "Manage App Store Subscription";

  useEffect(() => {
    base44.auth.me().then(setUser).catch(() => {});
  }, []);

  const handleLogout = () => {
    base44.auth.logout();
  };

  const handleDeleteAccount = async () => {
    setIsDeleting(true);
    setDeleteError("");
    try {
      await base44.auth.deleteAccount();
    } catch (error) {
      setDeleteError(error.message || "Could not delete your account. Please contact support.");
      setIsDeleting(false);
    }
  };

  const handleBillingPortal = async () => {
    setBillingError("");
    setBillingLoading(true);
    try {
      if (isGooglePlayBillingUser) {
        openGooglePlaySubscriptionManagement(user?.plan_key || user?.calculator_tier_id);
        setBillingLoading(false);
        return;
      }
      if (isAppleBillingUser || isIosNative) {
        openAppleAppStoreSubscriptionManagement();
        setBillingLoading(false);
        return;
      }
      await base44.commerce.openBillingPortal();
    } catch (error) {
      setBillingError(error.message || "Could not open billing. Please contact sales.");
      setBillingLoading(false);
    }
  };

  const handleRefreshApp = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      await refreshApp(window.__necalcul8rPendingUpdate?.targetSha);
    } catch {
      setRefreshing(false);
      window.location.reload();
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      className="max-w-lg mx-auto space-y-5"
    >
      {/* Hero */}
      <div className="rounded-2xl bg-gradient-to-br from-slate-700 to-slate-900 p-5 text-white shadow-xl">
        <div className="flex items-center gap-3">
          <div className="w-14 h-14 rounded-2xl bg-white/20 flex items-center justify-center">
            <User className="w-7 h-7 text-white" />
          </div>
          <div>
            <h1 className="text-xl font-extrabold leading-tight">{user?.full_name || "—"}</h1>
            <p className="text-sm text-slate-300 mt-0.5">{user?.email || "Loading..."}</p>
            {user?.org_name && (
              <p className="text-xs text-slate-300 mt-0.5">{user.org_name}</p>
            )}
            <span className="inline-block mt-1.5 text-[10px] font-bold uppercase tracking-widest bg-white/20 text-white px-2 py-0.5 rounded-full">
              {profileBadgeLabel}
            </span>
          </div>
        </div>
      </div>

      {!isStandaloneDisplay() && !isAndroidNative && !isIosNative && (
      <button
        type="button"
        onClick={() => window.dispatchEvent(new Event("necalcul8r-show-install"))}
        className="block w-full text-left"
      >
        <div className="rounded-2xl bg-card border border-border/60 shadow-sm overflow-hidden">
          <div className="w-full flex items-center gap-3 px-5 py-4 text-sm font-semibold text-foreground hover:bg-muted active:bg-muted/80 transition-colors">
            <Download className="w-4 h-4 text-muted-foreground" />
            Install on this phone
          </div>
        </div>
      </button>
      )}

      <button
        type="button"
        onClick={handleRefreshApp}
        disabled={refreshing}
        className="block w-full text-left disabled:opacity-60"
      >
        <div className="rounded-2xl bg-card border border-border/60 shadow-sm overflow-hidden">
          <div className="w-full flex items-center gap-3 px-5 py-4 text-sm font-semibold text-foreground hover:bg-muted active:bg-muted/80 transition-colors">
            <RefreshCw className={`w-4 h-4 text-muted-foreground ${refreshing ? "animate-spin" : ""}`} />
            Refresh / Update App
          </div>
        </div>
      </button>

      <Link to="/projects" className="block">
        <div className="rounded-2xl bg-card border border-border/60 shadow-sm overflow-hidden">
          <div className="w-full flex items-center gap-3 px-5 py-4 text-sm font-semibold text-foreground hover:bg-muted active:bg-muted/80 transition-colors">
            <FolderOpen className="w-4 h-4 text-muted-foreground" />
            My Projects
          </div>
        </div>
      </Link>

      <div className="rounded-2xl bg-card border border-border/60 shadow-sm overflow-hidden">
        <Link
          to="/purchase"
          className="w-full flex items-center gap-3 px-5 py-4 text-sm font-semibold text-foreground hover:bg-muted active:bg-muted/80 transition-colors"
        >
          <ShoppingCart className="w-4 h-4 text-muted-foreground" />
          Purchase Now
        </Link>
        <button
          type="button"
          onClick={() => openAssistantPanel()}
          className="w-full flex items-center gap-3 px-5 py-4 text-sm font-semibold text-foreground hover:bg-muted active:bg-muted/80 transition-colors border-t border-border/40"
        >
          <Bot className="w-4 h-4 text-muted-foreground" />
          {canUseAssistant ? "NEC Accuracy Assistant" : "NEC Accuracy Assistant (upgrade)"}
        </button>
        {canManageBilling && (
          <button
            type="button"
            onClick={handleBillingPortal}
            disabled={billingLoading}
            className="w-full flex items-center gap-3 px-5 py-4 text-sm font-semibold text-foreground hover:bg-muted active:bg-muted/80 disabled:opacity-60 transition-colors border-t border-border/40"
          >
            <CreditCard className="w-4 h-4 text-muted-foreground" />
            {billingActionLabel}
          </button>
        )}
        {billingError && (
          <div className="px-5 pb-4 text-xs text-destructive">
            {billingError}
          </div>
        )}
      </div>

      {/* Admin links */}
      {(canManageUsers || isPlatformAdmin) && (
        <div className="rounded-2xl bg-card border border-border/60 shadow-sm overflow-hidden">
          {canManageUsers && (
            <Link to="/admin/users" className="block">
              <div className="w-full flex items-center gap-3 px-5 py-4 text-sm font-semibold text-foreground hover:bg-muted active:bg-muted/80 transition-colors border-b border-border/40">
                <Users className="w-4 h-4 text-muted-foreground" />
                User Management
              </div>
            </Link>
          )}
          {isPlatformAdmin && (
            <>
              <Link to="/admin/calculator-tiers" className="block">
                <div className="w-full flex items-center gap-3 px-5 py-4 text-sm font-semibold text-foreground hover:bg-muted active:bg-muted/80 transition-colors border-b border-border/40">
                  <SlidersHorizontal className="w-4 h-4 text-muted-foreground" />
                  Calculator Tiers
                </div>
              </Link>
              <Link to="/admin/revenue" className="block">
                <div className="w-full flex items-center gap-3 px-5 py-4 text-sm font-semibold text-foreground hover:bg-muted active:bg-muted/80 transition-colors border-b border-border/40">
                  <DollarSign className="w-4 h-4 text-muted-foreground" />
                  Revenue Dashboard
                </div>
              </Link>
              <Link to="/admin/reports" className="block">
                <div className="w-full flex items-center gap-3 px-5 py-4 text-sm font-semibold text-foreground hover:bg-muted active:bg-muted/80 transition-colors">
                  <Flag className="w-4 h-4 text-muted-foreground" />
                  Discrepancy Reports
                </div>
              </Link>
            </>
          )}
        </div>
      )}

      {/* Actions */}
      <div className="rounded-2xl bg-card border border-border/60 shadow-sm overflow-hidden">
        <button
          onClick={handleLogout}
          className="w-full flex items-center gap-3 px-5 py-4 text-sm font-semibold text-foreground hover:bg-muted active:bg-muted/80 transition-colors border-b border-border/40"
        >
          <LogOut className="w-4 h-4 text-muted-foreground" />
          Sign Out
        </button>
        <button
          onClick={() => setShowDeleteDialog(true)}
          className="w-full flex items-center gap-3 px-5 py-4 text-sm font-semibold text-destructive hover:bg-destructive/10 active:bg-destructive/20 transition-colors"
        >
          <Trash2 className="w-4 h-4" />
          Delete Account
        </button>
      </div>

      {/* App info */}
      <div className="text-center text-[11px] text-muted-foreground space-y-2 pb-4">
        <p className="font-bold">NEC Suite · Electrical Tools</p>
        <p>NEC 2017 / 2020 verified · 2023 / 2026 pending</p>
        <div className="flex items-center justify-center gap-3">
          <Link to="/privacy" className="underline underline-offset-2 hover:text-foreground">
            Privacy Policy
          </Link>
          <span aria-hidden="true">·</span>
          <Link to="/terms" className="underline underline-offset-2 hover:text-foreground">
            Terms of Service
          </Link>
          <span aria-hidden="true">·</span>
          <Link to="/eula" className="underline underline-offset-2 hover:text-foreground">
            EULA
          </Link>
        </div>
      </div>

      {/* Delete confirmation */}
      <AlertDialog open={showDeleteDialog} onOpenChange={setShowDeleteDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <ShieldAlert className="w-5 h-5 text-destructive" />
              Delete Account?
            </AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete your account and all associated data. This action <strong>cannot be undone</strong>.
              {isGooglePlayBillingUser && (
                <>
                  <br />
                  Deleting your NECalcul8r account does not cancel your Google Play subscription. Manage or cancel it in Google Play before deleting your account if you want billing to stop.
                </>
              )}
              {(isAppleBillingUser || isIosNative) && (
                <>
                  <br />
                  Deleting your NECalcul8r account does not cancel your App Store subscription. Manage or cancel it in Settings → Apple ID → Subscriptions before deleting your account if you want billing to stop.
                </>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {deleteError && (
            <p className="text-sm font-medium text-destructive">{deleteError}</p>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isDeleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={(event) => {
                event.preventDefault();
                handleDeleteAccount();
              }}
              disabled={isDeleting}
            >
              {isDeleting ? "Deleting…" : "Delete My Account"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </motion.div>
  );
}