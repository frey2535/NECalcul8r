import React from 'react'
import ReactDOM from 'react-dom/client'
import App from '@/App.jsx'
import '@/index.css'
import { registerServiceWorker } from '@/lib/pwa'
import { startPwaAnalytics } from '@/lib/pwaAnalytics'

function isLocalHost(hostname) {
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]" || /\.localhost$/.test(hostname);
}

// GitHub Pages custom domains still serve HTTP unless Enforce HTTPS is on.
// Do not boot React/auth/SW on http: — in-flight getUser() aborts on the
// upgrade and surfaces as "Unable to verify your session".
if (typeof window !== "undefined" && window.location.protocol === "http:" && !isLocalHost(window.location.hostname)) {
  window.location.replace(
    "https://" + window.location.host + window.location.pathname + window.location.search + window.location.hash
  );
} else {
registerServiceWorker()
startPwaAnalytics()

try {
  const redirect = window.sessionStorage.getItem("necalcul8r_redirect");
  if (redirect && window.location.pathname === "/") {
    window.sessionStorage.removeItem("necalcul8r_redirect");
    window.history.replaceState(null, "", redirect);
  }
} catch {
  // Ignore storage failures and continue with the normal app route.
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <App />
)
}
