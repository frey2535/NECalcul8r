import {
  BEFORE_REFRESH_EVENT,
  REDIRECT_KEY,
  RESET_ERRORS_EVENT,
  clearStaleAppErrors,
  preserveOpenRoute,
  refreshCurrentFlowApp,
} from "../src/lib/appRefresh.js";

function assert(cond, message) {
  if (!cond) {
    console.error("FAIL", message);
    process.exitCode = 1;
  }
}

function mem() {
  const store = new Map();
  return {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => { store.set(key, String(value)); },
    removeItem: (key) => { store.delete(key); },
    clear: () => store.clear(),
  };
}

const events = [];
const unregistered = [];
const deletedCaches = [];
const replaced = [];
const local = mem();
const session = mem();

local.setItem("necalcul8r-cursor-agent-session-v1", JSON.stringify({ agentId: "keep-me" }));

globalThis.window = {
  location: {
    href: "https://necalcul8r.currentflowconsulting.org/calculator/dwelling-optional?year=2023",
    pathname: "/calculator/dwelling-optional",
    search: "?year=2023",
    hash: "",
    origin: "https://necalcul8r.currentflowconsulting.org",
    replace: (url) => { replaced.push(String(url)); },
  },
  sessionStorage: session,
  localStorage: local,
  dispatchEvent: (event) => { events.push(event); return true; },
  CustomEvent: class CustomEvent {
    constructor(type, init) {
      this.type = type;
      this.detail = init?.detail;
    }
  },
};
globalThis.sessionStorage = session;
globalThis.localStorage = local;

const serviceWorker = {
  controller: {
    postMessage: (msg) => { unregistered.push(msg); },
  },
  getRegistrations: async () => [
    {
      waiting: { postMessage: (msg) => { unregistered.push(msg); } },
      unregister: async () => { unregistered.push("unregistered"); return true; },
    },
  ],
};
const cacheStore = {
  keys: async () => ["necalcul8r-shell-v9", "workbox-precache"],
  delete: async (key) => { deletedCaches.push(key); return true; },
};

preserveOpenRoute("abc123");
assert(events.some((event) => event.type === BEFORE_REFRESH_EVENT), "preserve dispatches before-update");
assert(session.getItem(REDIRECT_KEY) === "/calculator/dwelling-optional?year=2023", "open calculator route is remembered");
assert(local.getItem("necalcul8r-cursor-agent-session-v1"), "preserve does not wipe the cursor agent session");

clearStaleAppErrors();
assert(events.some((event) => event.type === RESET_ERRORS_EVENT), "reset-errors is dispatched for banners and crash boundaries");

replaced.length = 0;
unregistered.length = 0;
deletedCaches.length = 0;

const result = await refreshCurrentFlowApp({
  waitMs: 0,
  fetchImpl: async (url) => {
    assert(String(url).includes("build-version.json"), "refresh fetches build-version.json");
    assert(String(url).includes("t="), "build-version.json fetch is cache-busted");
    return { ok: true, json: async () => ({ sha: "live-sha-from-host" }) };
  },
  locationImpl: window.location,
  serviceWorker,
  cacheStore,
});

assert(result.remoteSha === "live-sha-from-host", "refresh reads the live SHA");
assert(result.sha === "live-sha-from-host", "reload targets the live SHA even when no popup appeared");
assert(unregistered.includes("unregistered"), "stale service workers are unregistered");
assert(unregistered.some((item) => item?.type === "SKIP_WAITING"), "waiting workers are told to skip waiting");
assert(unregistered.some((item) => item?.type === "NECALCUL8R_SKIP_WAITING"), "NECalcul8r workers are told to skip waiting");
assert(unregistered.some((item) => item?.type === "NECALCUL8R_CLEAR_CACHES"), "controlling worker is told to clear caches");
assert(deletedCaches.includes("necalcul8r-shell-v9") && deletedCaches.includes("workbox-precache"), "Cache API stores are deleted");
assert(replaced.length === 1, "refresh reloads once onto the new build");
assert(replaced[0].includes("build=live-sha-from-host"), "reload URL carries the live SHA");
assert(replaced[0].includes("/calculator/dwelling-optional"), "reload keeps the open calculator route");
assert(replaced[0].includes("t="), "reload URL is cache-busted");
assert(local.getItem("necalcul8r-cursor-agent-session-v1"), "refresh does not wipe the cursor agent session");

if (!process.exitCode) console.log("appRefresh ok");
