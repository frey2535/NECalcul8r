import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  collectSpaFallbackRoutes,
  writeSpaFallbackFiles,
} from "./spaFallbackRoutes.mjs";

function assert(cond, message) {
  if (!cond) {
    console.error("FAIL", message);
    process.exitCode = 1;
  }
}

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const routes = collectSpaFallbackRoutes(rootDir);

assert(routes.includes("login"), "login is a GitHub Pages fallback route");
assert(routes.includes("admin/pwa-analytics"), "admin/pwa-analytics is a GitHub Pages fallback route");
assert(routes.includes("calculator/voltage_drop"), "voltage_drop calculator is a GitHub Pages fallback route");
assert(routes.includes("calculator/dwelling_standard"), "dwelling_standard calculator is a GitHub Pages fallback route");
assert(routes.filter((route) => route.startsWith("calculator/")).length >= 40, "every catalog calculator has a fallback folder");

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "nec-spa-"));
const indexHtml = "<!doctype html><title>shell</title><div id='root'></div>";
writeSpaFallbackFiles(tmp, indexHtml, routes);
assert(
  fs.readFileSync(path.join(tmp, "404.html"), "utf8") === indexHtml,
  "dist/404.html is the app shell, not a bounce to /",
);
assert(
  fs.readFileSync(path.join(tmp, "calculator/voltage_drop/index.html"), "utf8") === indexHtml,
  "calculator deep links get index.html on GitHub Pages",
);
fs.rmSync(tmp, { recursive: true, force: true });

const sw = fs.readFileSync(path.join(rootDir, "public/sw.js"), "utf8");
assert(sw.includes('const CACHE = "necalcul8r-shell-v12"'), "service worker cache bumped so the SPA 404 fallback installs");
assert(sw.includes("isNavigation && response.status === 404"), "service worker serves the app shell for GitHub Pages 404 navigations");
assert(!sw.includes("client.navigate"), "service worker must not navigate open clients");

const index = fs.readFileSync(path.join(rootDir, "index.html"), "utf8");
assert(index.includes('window.location.protocol === "http:"'), "boot script upgrades GitHub Pages HTTP to HTTPS");
assert(index.includes("reg.unregister()"), "stale-shell recovery unregisters service workers before reload");

const install = fs.readFileSync(path.join(rootDir, "src/components/InstallAppPrompt.jsx"), "utf8");
assert(install.includes("Never auto-open"), "install modal must not auto-open on landing (desktop or phone)");
assert(!install.includes("isMobile && !wasDismissedRecently()"), "install modal must not auto-open on mobile either");
assert(install.includes("necalcul8r-show-install"), "Profile → Install still opens the install dialog");

const register = fs.readFileSync(path.join(rootDir, "src/pages/Register.jsx"), "utf8");
assert(register.includes("acceptLogin(result.user)"), "register updates auth state without a full reload");
assert(register.includes('navigate("/", { replace: true })'), "register navigates in-app like login");

if (!process.exitCode) console.log("pages spa / https / install-prompt production checks passed");
