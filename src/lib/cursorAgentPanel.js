/** Open the shared floating Cursor agent panel without leaving the current screen. */
export const OPEN_CURSOR_AGENT_EVENT = "necalcul8r-open-cursor-agent";

export function openCursorAgentPanel(detail = {}) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(OPEN_CURSOR_AGENT_EVENT, { detail }));
}
