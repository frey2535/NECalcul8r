import fs from "node:fs";
import path from "node:path";

/** GitHub Pages has no SPA rewrite. Each of these paths gets a copy of index.html. */
export const STATIC_SPA_FALLBACK_ROUTES = [
  "login",
  "register",
  "forgot-password",
  "reset-password",
  "from-buildr",
  "landing",
  "privacy",
  "terms",
  "eula",
  "purchase",
  "projects",
  "history",
  "new-analysis",
  "results",
  "profile",
  "nec-tables",
  "admin/users",
  "admin/audit",
  "admin/reports",
  "admin/coverage",
  "admin/codebook",
  "admin/verification",
  "admin/calculator-tiers",
  "admin/revenue",
  "admin/pwa-analytics",
  "accuracy-assistant",
  "admin/cursor-agent",
];

export function calculatorSpaFallbackRoutes(rootDir) {
  const catalogPath = path.join(rootDir, "src/data/calculatorCatalog.js");
  const text = fs.readFileSync(catalogPath, "utf8");
  const ids = [...text.matchAll(/\bid:\s*"([a-z0-9_]+)"/g)].map((match) => match[1]);
  return [...new Set(ids)].map((id) => `calculator/${id}`);
}

export function collectSpaFallbackRoutes(rootDir) {
  return [...STATIC_SPA_FALLBACK_ROUTES, ...calculatorSpaFallbackRoutes(rootDir)];
}

export function writeSpaFallbackFiles(outDir, indexHtml, routes) {
  for (const route of routes) {
    const routeDir = path.join(outDir, route);
    fs.mkdirSync(routeDir, { recursive: true });
    fs.writeFileSync(path.join(routeDir, "index.html"), indexHtml);
  }
  // GitHub Pages serves this document for unknown paths (status 404).
  // Using the real app shell lets React Router keep /calculator/:id and PWA shortcuts.
  fs.writeFileSync(path.join(outDir, "404.html"), indexHtml);
}
