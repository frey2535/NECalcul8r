import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function assert(cond, message) {
  if (!cond) {
    console.error("FAIL", message);
    process.exitCode = 1;
  }
}

function read(rel) {
  return readFileSync(join(root, rel), "utf8");
}

const layout = read("src/components/layout/AppLayout.jsx");
const chat = read("src/components/admin/CursorAgentChat.jsx");
const panel = read("src/components/platform/SisterCursorAgentPanel.jsx");
const panelLib = read("src/lib/sisterCursorAgent/panel.js");
const refreshBtn = read("src/components/AppRefreshButton.jsx");
const refreshLib = read("src/lib/appRefresh.js");
const sw = read("public/sw.js");
const admin = read("src/pages/admin/CursorAgent.jsx");

assert(layout.includes("AppRefreshButton"), "header mounts the labeled Refresh button");
assert(layout.includes("<CursorAgentChat"), "layout mounts the shared Cursor agent globally like Estim8r");
assert(layout.includes("openCursorAgentPanel"), "header Cursor opens the floating panel for platform admins");
assert(layout.includes("data-testid={isPlatformAdmin ? \"owner-cursor-chat-header\""), "admin Cursor header uses the sister-app test id");

assert(refreshBtn.includes("data-testid=\"app-refresh-button\""), "refresh button is labeled and testable");
assert(refreshBtn.includes("Refreshing…"), "refresh button shows busy copy");
assert(refreshBtn.includes("refreshCurrentFlowApp"), "button runs the full install-update path");

assert(refreshLib.includes("getRegistrations"), "refresh unregisters leftover service workers");
assert(refreshLib.includes("SKIP_WAITING"), "refresh skip-waits waiting workers");
assert(refreshLib.includes("build-version.json"), "refresh fetches the live SHA");
assert(refreshLib.includes("searchParams.set(\"build\""), "reload URL carries the live SHA");

assert(sw.includes("SKIP_WAITING"), "service worker accepts SKIP_WAITING like sister apps");
assert(/necalcul8r-shell-v(?:1[1-9]|[2-9][0-9])/.test(sw), "service worker cache is at least v11, with the activation-loop fix");

assert(panel.includes("data-sister-cursor-agent"), "shared panel chrome is present");
assert(/\bNew\b/.test(panel), "shared panel keeps the orange New control");
assert(panelLib.includes("PANEL_MIN_TOP"), "shared panel geometry lib is unchanged");

assert(chat.includes("SisterCursorAgentPanel"), "in-app agent uses the shared floating panel");
assert(chat.includes("Discuss (immediate)"), "Discuss stays above the screenshot checkbox");
assert(chat.includes("Send to Cloud Agent"), "Send to Cloud Agent stays next to Discuss");
assert(chat.includes("flex flex-nowrap items-center gap-2"), "Discuss vs Send stay on one line");
assert(chat.includes("OPEN_CURSOR_AGENT_EVENT"), "floating panel opens from the sister-app header event");
assert(chat.includes("[data-sister-cursor-agent], input, textarea, select"), "screenshots hide the panel and inputs");

assert(!admin.includes("<CursorAgentChat"), "admin page does not mount a second launcher");
assert(admin.includes("openCursorAgentPanel"), "starting a Cloud Agent opens the shared panel");

if (!process.exitCode) console.log("cursor-agent-match ok");
