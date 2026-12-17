import React, { useCallback, useState } from "react";
import { RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils";
import { refreshCurrentFlowApp } from "@/lib/appRefresh";

export default function AppRefreshButton({ className, showLabel = true }) {
  const [busy, setBusy] = useState(false);

  const onRefresh = useCallback(async () => {
    if (busy) return;
    setBusy(true);
    try {
      await refreshCurrentFlowApp();
    } catch {
      setBusy(false);
      window.location.reload();
    }
  }, [busy]);

  return (
    <button
      type="button"
      data-testid="app-refresh-button"
      onClick={() => void onRefresh()}
      disabled={busy}
      aria-label="Refresh NECalcul8r and load the latest build"
      title="Clear errors, uninstall stale caches, and load the latest NECalcul8r build. The open calculator stays."
      className={cn(
        "inline-flex h-11 min-h-[44px] min-w-[44px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-3 text-sm font-bold text-white shadow-sm",
        "hover:bg-blue-700 active:bg-blue-800 disabled:opacity-60 dark:bg-orange-500 dark:hover:bg-orange-600",
        !showLabel && "px-0",
        className,
      )}
    >
      <RefreshCw className={cn("h-4 w-4 shrink-0", busy && "animate-spin")} />
      <span className={cn(!showLabel && "sr-only")}>{busy ? "Refreshing…" : "Refresh"}</span>
    </button>
  );
}
