import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  COMPACT_HEADER_MIN_PX,
  ROOMY_HEADER_MIN_PX,
  densityFromWidth,
} from "../src/hooks/useHeaderDensity.js";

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

assert(densityFromWidth(1440) === "roomy", "1440px desktop is roomy");
assert(densityFromWidth(1280) === "roomy", "1280px desktop is roomy");
assert(densityFromWidth(ROOMY_HEADER_MIN_PX) === "roomy", "roomy threshold is inclusive");
assert(densityFromWidth(1100) === "compact", "1100px laptop window is compact");
assert(densityFromWidth(COMPACT_HEADER_MIN_PX) === "compact", "compact threshold is inclusive");
assert(densityFromWidth(1024) === "compact", "1024px typical desktop window is compact");
assert(densityFromWidth(900) === "tight", "900px windowed desktop is tight");
assert(densityFromWidth(768) === "tight", "768px is tight");

const layout = read("src/components/layout/AppLayout.jsx");
const refreshBtn = read("src/components/AppRefreshButton.jsx");

assert(layout.includes("useHeaderDensity"), "header observes its own width");
assert(layout.includes("data-testid=\"app-header\""), "header is measurable");
assert(layout.includes("data-density={density}"), "density is exposed for layout checks");
assert(layout.includes("flex-nowrap"), "toolbar stays on one row instead of wrapping poorly");
assert(layout.includes("hidden min-w-0 items-center gap-0.5 lg:flex"), "primary tabs match Estim8r (desktop lg+)");
assert(layout.includes("lg:hidden fixed bottom-0"), "bottom nav covers narrower desktop like Estim8r");
assert(layout.includes("header-admin-menu"), "admin tools collapse into one menu");
assert(layout.includes("DropdownMenu"), "admin overflow uses a dropdown");
assert(!layout.includes("<Link to=\"/admin/pwa-analytics\">"), "PWA Analytics is not a dedicated header button");
assert(!layout.includes("<Link to=\"/admin/codebook\">"), "Codebook is not a dedicated header button");
assert(!layout.includes("<Link to=\"/admin/calculator-tiers\">"), "Tiers is not a dedicated header button");
assert(layout.includes("{showActionLabels ? <span>Cursor</span> : null}"), "Cursor label hides when the header is tight");
assert(layout.includes("showLabel={showActionLabels}"), "Refresh label hides when the header is tight");
assert(layout.includes("pb-24 lg:pb-8"), "page padding keeps room for the bottom nav below lg");

assert(refreshBtn.includes("showLabel = true"), "refresh button can drop its label to fit");
assert(refreshBtn.includes("sr-only"), "icon-only refresh keeps an accessible name");

if (!process.exitCode) console.log("header-layout ok");
