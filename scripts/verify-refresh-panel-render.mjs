/**
 * SSR-smoke the labeled Refresh button and shared Cursor agent panel.
 */
import { createServer } from "vite";
import React from "react";
import { renderToString } from "react-dom/server";

function assert(cond, message) {
  if (!cond) {
    console.error("FAIL", message);
    process.exitCode = 1;
  }
}

function installDomStubs() {
  if (!globalThis.window) globalThis.window = globalThis;
  if (!globalThis.document) {
    globalThis.document = {
      createElement: () => ({ style: {}, setAttribute() {}, appendChild() {}, remove() {}, removeChild() {} }),
      querySelector: () => null,
      querySelectorAll: () => [],
      documentElement: { style: {} },
      body: { style: {} },
    };
  }
  globalThis.localStorage = globalThis.localStorage || {
    getItem: () => null,
    setItem() {},
    removeItem() {},
  };
  globalThis.sessionStorage = globalThis.sessionStorage || globalThis.localStorage;
  globalThis.matchMedia = globalThis.matchMedia || (() => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }));
  globalThis.getComputedStyle = globalThis.getComputedStyle || (() => ({ getPropertyValue: () => "0px" }));
}

async function main() {
  installDomStubs();
  const server = await createServer({
    server: { middlewareMode: true },
    appType: "custom",
  });
  try {
    const { default: AppRefreshButton } = await server.ssrLoadModule("/src/components/AppRefreshButton.jsx");
    const refreshHtml = renderToString(React.createElement(AppRefreshButton));
    assert(refreshHtml.includes("data-testid=\"app-refresh-button\""), "refresh button renders test id");
    assert(/\bRefresh\b/.test(refreshHtml), "refresh button shows Refresh label");
    assert(refreshHtml.includes("aria-label=\"Refresh NECalcul8r and load the latest build\""), "refresh button announces full update");

    const panelMod = await server.ssrLoadModule("/src/components/platform/SisterCursorAgentPanel.jsx");
    const panelHtml = renderToString(React.createElement(panelMod.default, {
      title: "NECalcul8r Cursor Agent",
      screenLabel: "/calculator/dwelling-optional",
      modelLabel: "composer-2.5",
      configured: true,
      sessions: [{ id: "current", name: "Cursor session" }],
      activeSessionId: "current",
      messages: [],
      streamText: "",
      error: "",
      attachShot: true,
      input: "",
      busy: false,
      emptyHint: "Ask for a fix.",
      panelStorageKey: "necalcul8r.cursor.agent.panel",
      onOpenChange() {},
      onRefresh() {},
      onNew() {},
      onSelectSession() {},
      onAttachShot() {},
      onInput() {},
      onSend() {},
    }));
    assert(panelHtml.includes("data-sister-cursor-agent"), "shared panel chrome renders");
    assert(panelHtml.includes("NECalcul8r Cursor Agent"), "panel title renders");
    assert(/\bNew\b/.test(panelHtml), "orange New control renders");
    assert(panelHtml.includes("composer-2.5"), "green model bar renders");
    assert(/screenshot/i.test(panelHtml), "screenshot checkbox renders");

    const launcherHtml = renderToString(React.createElement(panelMod.SisterCursorAgentLauncher, { onOpen() {} }));
    assert(launcherHtml.length > 20, "closed-state launcher renders");
    await new Promise((resolve) => setTimeout(resolve, 300));
  } finally {
    await server.close();
  }
  if (!process.exitCode) console.log("refresh-panel-render ok");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
