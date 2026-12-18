import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { createSessionChecks, isSignedOutError, isRetryableAuthError, signedOutError, sessionRecoveryError, withAuthTimeout } from "../src/lib/authRecovery.js";

// Real SDK errors and app profile errors must be distinguished.
assert.equal(isSignedOutError(signedOutError()), true);
assert.equal(isSignedOutError({ name: "AuthSessionMissingError" }), true);
assert.equal(isSignedOutError({ code: "session_not_found" }), true);
assert.equal(isSignedOutError({ status: 503, message: "service unavailable" }), false);
assert.equal(isSignedOutError({ name: "AuthRetryableFetchError", status: 0 }), false);
assert.equal(isSignedOutError(sessionRecoveryError({ status: 401 })), false);
assert.equal(isSignedOutError({ code: "bad_jwt", status: 403 }), true);
assert.equal(isSignedOutError({ name: "AuthApiError", status: 401 }), true);
assert.equal(isRetryableAuthError({ name: "AuthRetryableFetchError", status: 0 }), true);
assert.equal(isRetryableAuthError({ name: "AbortError", message: "signal is aborted" }), true);
assert.equal(isRetryableAuthError(sessionRecoveryError({ name: "AbortError" })), false, "timed-out session recovery must not be retried");
assert.equal(isRetryableAuthError(signedOutError()), false);
assert.equal(isRetryableAuthError({ status: 503, message: "service unavailable" }), false);

const unconfigured = readFileSync(new URL("../src/api/base44Client.js", import.meta.url), "utf8");
assert.match(unconfigured, /me: async \(\) => \{ throw signedOutError\(\); \}/);
const supabaseAuth = readFileSync(new URL("../src/api/supabaseAuth.js", import.meta.url), "utf8");
assert.match(supabaseAuth, /client\.auth\.getSession\(\)/);
assert.match(supabaseAuth, /get-session-profile/);
assert.match(supabaseAuth, /session_profile/);
assert.match(supabaseAuth, /abortSignal/);
assert.match(readFileSync(new URL("../src/main.jsx", import.meta.url), "utf8"), /protocol === "http:"/);
assert.match(readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8"), /isPublicAppPath\(location\.pathname\)/);
assert.match(readFileSync(new URL("../src/lib/authRecovery.js", import.meta.url), "utf8"), /controller\?\.abort\(\)/);
assert.match(
  readFileSync(new URL("../supabase/migrations/20261218163000_fix_session_profile_rls.sql", import.meta.url), "utf8"),
  /set row_security = off/,
);
assert.match(
  readFileSync(new URL("../supabase/functions/get-session-profile/index.ts", import.meta.url), "utf8"),
  /requireUser/,
);

let resolve, reject, calls = 0;
const events = [];
const admin = { id: "verified-admin", is_platform_admin: true, access_status: "active" };
const checks = createSessionChecks({
  readUser: () => { calls++; return new Promise((res, rej) => { resolve = res; reject = rej; }); },
  onSuccess: (user) => events.push(["success", user]),
  onFailure: (error) => events.push(["failure", error]),
  onSettled: () => events.push(["settled"]),
  timeoutMs: 1000,
});
const initial = checks.check();
assert.equal(checks.check(), initial, "focus and visibility checks share one request");
await Promise.resolve();
assert.equal(calls, 1);
resolve(admin);
assert.equal(await initial, admin);
assert.deepEqual(events, [["success", admin], ["settled"]]);

const network = checks.check();
await Promise.resolve();
reject(sessionRecoveryError(new Error("connection unavailable")));
assert.equal(await network, null);
assert.equal(isSignedOutError(events.at(-2)[1]), false, "recoverable error is not logout");
const retry = checks.check();
await Promise.resolve();
resolve(admin);
assert.equal(await retry, admin, "retry restores verified access including admin and entitlements");

// Results from checks started before an explicit authentication change must not overwrite it.
const obsolete = checks.check();
await Promise.resolve();
const oldResolve = resolve;
checks.invalidate();
const before = events.length;
oldResolve({ id: "obsolete-user" });
assert.equal(await obsolete, null);
assert.equal(events.length, before);

const timedEvents = [];
const timed = createSessionChecks({
  readUser: () => new Promise(() => {}),
  onSuccess: () => assert.fail("timeout must not authorize access"),
  onFailure: (error) => timedEvents.push(error),
  onSettled: () => {},
  timeoutMs: 5,
});
assert.equal(await timed.check(), null);
assert.equal(timedEvents[0].type, "session_recovery");

let retryableCalls = 0;
const retried = createSessionChecks({
  readUser: async () => {
    retryableCalls += 1;
    if (retryableCalls === 1) {
      const err = new Error("Failed to fetch");
      err.name = "AuthRetryableFetchError";
      throw err;
    }
    return admin;
  },
  onSuccess: (user) => events.push(["retry-success", user]),
  onFailure: (error) => events.push(["retry-failure", error]),
  onSettled: () => {},
  timeoutMs: 2000,
});
assert.equal(await retried.check(), admin);
assert.equal(retryableCalls, 2, "transient fetch abort/failure is retried once");

// Execute the production service worker activation handler twice, as happens
// after a manual refresh/re-registration, with an open sign-in form.
const handlers = {};
let claims = 0;
let navigationCount = 0;
let messages = 0;
const deleted = [];
runInNewContext(readFileSync(new URL("../public/sw.js", import.meta.url), "utf8"), {
  self: {
    addEventListener: (name, callback) => { handlers[name] = callback; },
    clients: {
      claim: async () => { claims++; },
      matchAll: async () => [{
        url: "https://necalcul8r.currentflowconsulting.org/login?sw=necalcul8r-shell-v12",
        navigate: async () => { navigationCount++; },
        postMessage: () => { messages++; },
      }],
    },
  },
  caches: {
    keys: async () => ["necalcul8r-shell-v10", "necalcul8r-shell-v11", "necalcul8r-shell-v12", "other-cache"],
    delete: async (key) => { deleted.push(key); return true; },
  },
  URL,
});
for (let i = 0; i < 2; i++) {
  let work;
  handlers.activate({ waitUntil: (promise) => { work = promise; } });
  await work;
}
assert.equal(claims, 2);
assert.equal(navigationCount, 0, "activation never navigates open login forms");
assert.equal(messages, 0, "activation never requests another refresh");
assert.deepEqual(deleted, [
  "necalcul8r-shell-v10",
  "necalcul8r-shell-v11",
  "necalcul8r-shell-v10",
  "necalcul8r-shell-v11",
]);

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const pwa = read("../src/lib/pwa.js");
assert.match(pwa, /NECALCUL8R_SW_UPDATED"\) void checkBuild\(\)/);
assert.match(pwa, /remoteSha === currentSha/);
const login = read("../src/pages/Login.jsx");
assert.match(login, /acceptLogin\(currentUser\)/);
assert.match(login, /navigate\("\/", \{ replace: true \}\)/);
assert(!login.includes("window.location.href"), "successful login must not reload the application");
assert.match(read("../src/components/ProtectedRoute.jsx"), /Retry connection/);

let aborted = false;
const aborting = withAuthTimeout((signal) => new Promise((_, reject) => {
  signal.addEventListener("abort", () => {
    aborted = true;
    reject(Object.assign(new Error("aborted"), { name: "AbortError" }));
  });
}), 15);
assert.equal((await aborting.catch((error) => error)).type, "session_recovery");
assert.equal(aborted, true, "timeout must abort in-flight profile fetches");

console.log("auth recovery and service worker activation regression checks passed");
