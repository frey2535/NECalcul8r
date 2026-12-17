const UPDATE_ATTEMPT_KEY = "necalcul8r_update_attempted_sha";
const UPDATE_IN_PROGRESS_KEY = "necalcul8r_update_in_progress";
const STALE_ASSET_RELOADED_KEY = "necalcul8r_stale_asset_reloaded";
const APPLIED_KEY = "necalcul8r_applied_sha";
const UPDATE_INTENT_KEY = "necalcul8r_update_intent_v1";
const FETCH_TIMEOUT_MS = 2000;
const FETCH_TRIES = 2;

export const BEFORE_REFRESH_EVENT = "necalcul8r-before-update";
export const RESET_ERRORS_EVENT = "necalcul8r-clear-errors";
export const REDIRECT_KEY = "necalcul8r_redirect";

export function currentBuildSha() {
  let viteSha = "";
  try {
    viteSha = typeof import.meta.env === "undefined" ? "" : import.meta.env.VITE_APP_BUILD_SHA;
  } catch {
    viteSha = "";
  }
  return String(viteSha || (typeof window !== "undefined" ? window.__NECALCUL8R_BUILD_SHA__ : "") || "").trim();
}

function withTimeout(promise, timeoutMs) {
  return Promise.race([
    promise,
    new Promise((resolve) => setTimeout(resolve, timeoutMs)),
  ]);
}

function currentRoute() {
  if (typeof window === "undefined") return "/";
  return window.location.pathname + window.location.search + window.location.hash;
}

export function markUpdateIntent(targetSha) {
  try {
    sessionStorage.setItem(UPDATE_INTENT_KEY, JSON.stringify({
      targetSha: targetSha || "",
      route: currentRoute(),
      savedAt: new Date().toISOString(),
    }));
  } catch {
    /* best effort */
  }
}

export function preserveOpenRoute(targetSha = "") {
  try {
    sessionStorage.setItem(REDIRECT_KEY, currentRoute());
  } catch {
    /* private mode */
  }
  markUpdateIntent(targetSha);
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(BEFORE_REFRESH_EVENT, { detail: { targetSha: targetSha || "" } }));
  }
}

export function clearStaleAppErrors() {
  try {
    sessionStorage.removeItem(UPDATE_ATTEMPT_KEY);
    sessionStorage.removeItem(UPDATE_IN_PROGRESS_KEY);
    sessionStorage.removeItem(STALE_ASSET_RELOADED_KEY);
  } catch {
    /* sessionStorage can be unavailable in private mode */
  }
  if (typeof window === "undefined") return;
  try {
    window.dispatchEvent(new CustomEvent(RESET_ERRORS_EVENT, { detail: { source: "refresh" } }));
  } catch {
    /* event dispatch is best-effort before the reload */
  }
}

export function buildVersionUrls(now = Date.now(), nonce = Math.random().toString(36).slice(2)) {
  const bust = `t=${now}&n=${nonce}`;
  const origin = typeof window !== "undefined" && window.location?.origin ? window.location.origin : "";
  return [`/build-version.json?${bust}`, origin ? `${origin}/build-version.json?${bust}&abs=1` : null].filter(Boolean);
}

function fetchWithTimeout(fetchImpl, url, options, timeoutMs) {
  if (typeof AbortController === "undefined") return fetchImpl(url, options);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  return fetchImpl(url, { ...options, signal: controller.signal }).finally(() => clearTimeout(timer));
}

async function readSha(fetchImpl, url) {
  const response = await fetchWithTimeout(fetchImpl, url, {
    cache: "reload",
    headers: { "Cache-Control": "no-cache", Pragma: "no-cache" },
  }, FETCH_TIMEOUT_MS).catch(() => fetchWithTimeout(fetchImpl, url, { cache: "no-store" }, FETCH_TIMEOUT_MS));
  if (!response?.ok) return "";
  const data = await response.json();
  return String(data?.sha || "").trim();
}

export async function fetchRemoteBuildSha(fetchImpl = typeof fetch === "function" ? fetch : undefined) {
  if (typeof fetchImpl !== "function") return "";
  const urls = buildVersionUrls();
  for (let attempt = 0; attempt < FETCH_TRIES; attempt += 1) {
    for (const url of urls) {
      try {
        const sha = await readSha(fetchImpl, url);
        if (sha) return sha;
      } catch {
        /* next url or retry */
      }
    }
  }
  return "";
}

/**
 * Unregister leftover service workers, skip-waiting, and wipe Cache API stores
 * so a user-triggered Refresh installs the live build instead of a stale shell.
 */
export async function clearStaleClientCaches({
  serviceWorker = typeof navigator !== "undefined" ? navigator.serviceWorker : undefined,
  cacheStore = typeof window !== "undefined" && "caches" in window
    ? window.caches
    : (typeof caches !== "undefined" ? caches : null),
} = {}) {
  await withTimeout((async () => {
    try {
      if (serviceWorker?.controller) {
        try {
          serviceWorker.controller.postMessage({ type: "NECALCUL8R_CLEAR_CACHES" });
        } catch {
          /* cache-clear message is best effort */
        }
      }
      if (serviceWorker?.getRegistrations) {
        const regs = await serviceWorker.getRegistrations();
        await Promise.all(regs.map(async (reg) => {
          try {
            if (reg.waiting) {
              reg.waiting.postMessage({ type: "SKIP_WAITING" });
              reg.waiting.postMessage({ type: "NECALCUL8R_SKIP_WAITING" });
            }
          } catch {
            /* skipWaiting is best effort */
          }
          return reg.unregister().catch(() => false);
        }));
      }
    } catch {
      /* leftover workers are best effort */
    }
    try {
      if (cacheStore?.keys) {
        const keys = await cacheStore.keys();
        await Promise.all(keys.map((key) => cacheStore.delete(key).catch(() => false)));
      }
    } catch {
      /* leftover Cache API is best effort */
    }
  })(), 1500);
}

export async function applyNecalcul8rUpdate(targetSha, { location, serviceWorker, cacheStore } = {}) {
  const sha = targetSha || currentBuildSha();
  markUpdateIntent(sha);
  try {
    sessionStorage.setItem(UPDATE_IN_PROGRESS_KEY, String(Date.now()));
  } catch {
    /* private mode */
  }
  try {
    if (sha) {
      sessionStorage.setItem(UPDATE_ATTEMPT_KEY, JSON.stringify({
        sha,
        attemptedAt: Date.now(),
      }));
    }
  } catch {
    /* private mode */
  }
  try {
    if (sha && sha !== "local") localStorage.setItem(APPLIED_KEY, sha);
  } catch {
    /* private mode */
  }
  await clearStaleClientCaches({ serviceWorker, cacheStore });
  const loc = location || (typeof window !== "undefined" ? window.location : null);
  if (!loc?.href || typeof loc.replace !== "function") return sha;
  const next = new URL(loc.href);
  next.searchParams.set("t", String(Date.now()));
  if (sha && sha !== "local") next.searchParams.set("build", sha);
  next.searchParams.delete("update");
  loc.replace(next.toString());
  return sha;
}

/**
 * User-triggered refresh. Same work as "Update now", even if the popup never appeared:
 * preserve the open route, clear stale errors, drop leftover SW/Cache API, fetch the live SHA,
 * then reload onto that build.
 */
export async function refreshCurrentFlowApp({
  targetSha = "",
  fetchImpl,
  waitMs = 80,
  locationImpl,
  serviceWorker,
  cacheStore,
} = {}) {
  const remoteSha = await fetchRemoteBuildSha(fetchImpl);
  const sha = remoteSha || targetSha || currentBuildSha();
  preserveOpenRoute(sha);
  if (waitMs > 0) await new Promise((resolve) => setTimeout(resolve, waitMs));
  clearStaleAppErrors();
  await applyNecalcul8rUpdate(sha, { location: locationImpl, serviceWorker, cacheStore });
  return { sha, remoteSha };
}
