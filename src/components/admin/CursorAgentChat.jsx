import React, { useCallback, useEffect, useLayoutEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { askAssistant } from "@/components/NecAccuracyChat";
import SisterCursorAgentPanel, { SisterCursorAgentLauncher } from "@/components/platform/SisterCursorAgentPanel";
import { useAuth } from "@/lib/AuthContext";
import { useNECYear } from "@/context/NECYearContext";
import { getResolvedEntitlement } from "@/lib/pricing";
import {
  collectAgentScreenContext,
  formatAgentScreenContext,
} from "@/lib/agentScreenContext";
import { OPEN_CURSOR_AGENT_EVENT } from "@/lib/cursorAgentPanel";

const STORAGE_KEY = "necalcul8r-cursor-agent-session-v1";
const PANEL_KEY = "necalcul8r.cursor.agent.panel";
const OPEN_KEY = "necalcul8r.cursor.agent.panel.open";
const DRAFT_KEY = "necalcul8r.cursor.agent.panel.draft";
const ACTIVE_RUN = new Set(["CREATING", "RUNNING", "QUEUED", "PENDING"]);

function isActiveRunStatus(status) {
  return ACTIVE_RUN.has(String(status || "").toUpperCase());
}

function loadStoredSession() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed?.agentId) return null;
    return parsed;
  } catch {
    return null;
  }
}

function saveStoredSession(session) {
  try {
    if (!session?.agentId) {
      if (!session) localStorage.removeItem(STORAGE_KEY);
      return;
    }
    const persistable = {
      ...session,
      messages: (session.messages || []).map(({ screenshot, ...rest }) => rest),
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(persistable));
  } catch {
    // ignore quota / private mode
  }
}

function readSessionFlag(key, fallback) {
  try {
    const raw = sessionStorage.getItem(key);
    if (raw == null) return fallback;
    return raw;
  } catch {
    return fallback;
  }
}

function writeSessionFlag(key, value) {
  try {
    sessionStorage.setItem(key, value);
  } catch {
    // ignore quota / private mode
  }
}

async function captureScreen() {
  const root = document.body;
  const { default: html2canvas } = await import("html2canvas");
  const canvas = await html2canvas(root, {
    backgroundColor: "#ffffff",
    logging: false,
    useCORS: false,
    scale: Math.min(1, 1280 / Math.max(root.clientWidth, 1)),
    onclone: (clonedDocument) => {
      clonedDocument.querySelectorAll(
        "[data-sister-cursor-agent], input, textarea, select, [contenteditable]",
      ).forEach((el) => {
        el.style.setProperty("visibility", "hidden", "important");
      });
    },
  });
  return canvas.toDataURL("image/jpeg", 0.72);
}

function DiscussAgentModeBar({ mode, onModeChange }) {
  const [host, setHost] = useState(null);

  useLayoutEffect(() => {
    const panel = document.querySelector("[data-sister-cursor-agent]");
    const checkboxLabel = panel?.querySelector("label");
    if (!checkboxLabel?.parentElement) {
      setHost(null);
      return undefined;
    }
    const bar = document.createElement("div");
    bar.setAttribute("data-cursor-agent-mode-bar", "true");
    checkboxLabel.parentElement.insertBefore(bar, checkboxLabel);
    setHost(bar);
    return () => {
      bar.remove();
      setHost(null);
    };
  }, []);

  if (!host) return null;
  return createPortal(
    <div className="flex flex-nowrap items-center gap-2 px-1">
      <button
        type="button"
        className={`shrink-0 rounded-lg border px-2.5 py-1 text-xs font-semibold ${
          mode === "discuss" ? "border-blue-500 bg-blue-50 text-blue-700" : "border-border text-muted-foreground"
        }`}
        onClick={() => onModeChange("discuss")}
      >
        Discuss (immediate)
      </button>
      <button
        type="button"
        className={`shrink-0 rounded-lg border px-2.5 py-1 text-xs font-semibold ${
          mode === "agent" ? "border-blue-500 bg-blue-50 text-blue-700" : "border-border text-muted-foreground"
        }`}
        onClick={() => onModeChange("agent")}
      >
        Send to Cloud Agent
      </button>
    </div>,
    host,
  );
}

/**
 * In-app Cloud Agent session + conversational discussion.
 * Default send = discuss immediately (like this chat). Optional = dispatch follow-up to the Cloud Agent.
 */
export default function CursorAgentChat({
  initialSession = null,
  onClear,
  discussAllowed = true,
}) {
  const location = useLocation();
  const { user } = useAuth();
  const { year } = useNECYear();
  const entitlement = getResolvedEntitlement(user);
  const [session, setSession] = useState(() => initialSession || loadStoredSession());
  const [draft, setDraft] = useState(() => readSessionFlag(DRAFT_KEY, "") || "");
  const [open, setOpen] = useState(() => readSessionFlag(OPEN_KEY, "0") === "1");
  const [attachShot, setAttachShot] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [live, setLive] = useState(null);
  const [mode, setMode] = useState("discuss"); // discuss | agent

  useEffect(() => {
    if (initialSession?.agentId) {
      setSession(initialSession);
      saveStoredSession(initialSession);
      setOpen(true);
    }
  }, [initialSession]);

  useEffect(() => {
    const onOpen = (event) => {
      const nextSession = event?.detail?.session;
      if (nextSession?.agentId) {
        setSession(nextSession);
        saveStoredSession(nextSession);
      }
      setOpen(true);
    };
    window.addEventListener(OPEN_CURSOR_AGENT_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_CURSOR_AGENT_EVENT, onOpen);
  }, []);

  useEffect(() => {
    if (session?.agentId) saveStoredSession(session);
  }, [session]);

  useEffect(() => {
    writeSessionFlag(OPEN_KEY, open ? "1" : "0");
  }, [open]);

  useEffect(() => {
    writeSessionFlag(DRAFT_KEY, draft);
  }, [draft]);

  const messages = useMemo(() => session?.messages || [], [session]);

  const refreshStatus = useCallback(async () => {
    if (!session?.agentId) return null;
    const response = await base44.functions.invoke("cursor-agent-session", {
      action: "status",
      agentId: session.agentId,
      runId: session.runId || undefined,
    });
    const payload = response?.data || response || {};
    const agent = payload.agent || {};
    const run = payload.run || null;
    const runs = Array.isArray(payload.runs) ? payload.runs : [];

    setLive({ agent, run, runs });

    setSession((current) => {
      if (!current) return current;
      const nextMessages = [...(current.messages || [])];
      const resultText = run?.result;
      if (resultText && run?.runId) {
        const already = nextMessages.some(
          (item) => item.role === "assistant" && item.runId === run.runId,
        );
        if (!already) {
          nextMessages.push({
            id: `assistant-${run.runId}`,
            role: "assistant",
            kind: "agent",
            text: resultText,
            runId: run.runId,
            at: run.updatedAt || new Date().toISOString(),
            prUrl: run?.git?.prUrl || "",
          });
        }
      }
      return {
        ...current,
        name: agent.name || current.name,
        status: agent.status || current.status,
        runId: run?.runId || agent.latestRunId || current.runId,
        runStatus: run?.status || current.runStatus,
        url: agent.url || current.url,
        git: run?.git || current.git || null,
        messages: nextMessages,
      };
    });

    return payload;
  }, [session?.agentId, session?.runId]);

  useEffect(() => {
    if (!session?.agentId) return undefined;
    let cancelled = false;
    const tick = async () => {
      try {
        if (!cancelled) await refreshStatus();
      } catch (nextError) {
        if (!cancelled) setError(nextError?.message || "Could not refresh agent status.");
      }
    };
    tick();
    const interval = window.setInterval(tick, 5000);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [session?.agentId, refreshStatus]);

  const runStatus = live?.run?.status || session?.runStatus || "UNKNOWN";
  const agentStatus = live?.agent?.status || session?.status || "UNKNOWN";
  const waiting = Boolean(session?.agentId) && (
    isActiveRunStatus(runStatus)
    || (String(agentStatus).toUpperCase() === "ACTIVE" && isActiveRunStatus(runStatus))
  );

  const collectScreen = (screenshot) => {
    const screen = collectAgentScreenContext({
      pathname: location.pathname,
      search: location.search,
      hash: location.hash,
      necYear: year,
      user,
      entitlementLabel: entitlement?.label || entitlement?.planKey || "",
    });
    if (screenshot) {
      screen.screenshotAttached = true;
      screen.screenshotNote = "Owner attached a viewport screenshot in the chat. Inputs and the agent panel were hidden. The image itself is shown on the user message, not sent as raw bytes.";
    }
    return screen;
  };

  const appendMessage = (message) => {
    setSession((current) => {
      if (current) {
        return {
          ...current,
          messages: [...(current.messages || []), message],
        };
      }
      return {
        agentId: null,
        name: "Cursor session",
        messages: [message],
      };
    });
  };

  const sendDiscuss = async () => {
    const text = draft.trim();
    if (!text || busy || !discussAllowed) return;
    setBusy(true);
    setError("");
    let screenshot = "";
    try {
      if (attachShot) screenshot = await captureScreen();
    } catch {
      screenshot = "";
    }
    const userMessage = {
      id: `user-discuss-${Date.now()}`,
      role: "user",
      kind: "discuss",
      text,
      screenshot,
      at: new Date().toISOString(),
    };
    appendMessage(userMessage);
    setDraft("");
    try {
      const history = [...messages, userMessage]
        .filter((item) => item.role === "user" || item.role === "assistant")
        .slice(-30)
        .map((item) => ({ role: item.role, content: item.text }));
      const agentContext = [
        session?.agentId ? `agentId=${session.agentId}` : null,
        session?.name ? `name=${session.name}` : null,
        `agentStatus=${agentStatus}`,
        `runStatus=${runStatus}`,
      ].filter(Boolean).join("\n");
      const screen = collectScreen(screenshot);
      const reply = await askAssistant({
        messages: history,
        agentContext: [agentContext, formatAgentScreenContext(screen)].filter(Boolean).join("\n\n"),
        screenContext: screen,
      });
      appendMessage({
        id: `assistant-discuss-${Date.now()}`,
        role: "assistant",
        kind: "discuss",
        text: reply,
        at: new Date().toISOString(),
      });
    } catch (nextError) {
      setError(nextError?.message || "Discussion reply failed.");
    } finally {
      setBusy(false);
    }
  };

  const sendFollowUp = async () => {
    const text = draft.trim();
    if (!text || !session?.agentId || waiting) return;
    setBusy(true);
    setError("");
    let screenshot = "";
    try {
      if (attachShot) screenshot = await captureScreen();
    } catch {
      screenshot = "";
    }
    try {
      appendMessage({
        id: `user-agent-${Date.now()}`,
        role: "user",
        kind: "agent",
        text,
        screenshot,
        at: new Date().toISOString(),
      });
      setDraft("");

      const screen = collectScreen(screenshot);
      const response = await base44.functions.invoke("cursor-agent-session", {
        action: "followup",
        agentId: session.agentId,
        prompt: text,
        screenContext: screen,
      });
      const payload = response?.data || response || {};
      const run = payload.run || {};
      setSession((current) => current ? {
        ...current,
        runId: run.runId || current.runId,
        runStatus: run.status || "CREATING",
        status: payload.agent?.status || current.status,
      } : current);
      await refreshStatus();
    } catch (nextError) {
      setError(nextError?.message || "Follow-up failed.");
    } finally {
      setBusy(false);
    }
  };

  const onSend = () => {
    if (mode === "agent") {
      if (!session?.agentId) {
        setError("Start a Cloud Agent run first, then use Send to Cloud Agent.");
        return;
      }
      if (waiting) {
        setError("Wait for the current Cloud Agent run to finish.");
        return;
      }
      return sendFollowUp();
    }
    if (!discussAllowed) {
      setError("Upgrade to a paid plan to discuss in this chat.");
      return;
    }
    return sendDiscuss();
  };

  if (!open) {
    return <SisterCursorAgentLauncher onOpen={() => setOpen(true)} />;
  }

  return (
    <>
      <SisterCursorAgentPanel
        title="NECalcul8r Cursor Agent"
        screenLabel={location.pathname}
        modelLabel="composer-2.5"
        configured={true}
        sessions={[{ id: session?.agentId || "current", name: session?.name || "Cursor session" }]}
        activeSessionId={session?.agentId || "current"}
        messages={(session?.messages || []).map((message) => ({
          id: message.id,
          role: message.role,
          content: message.text,
          prUrl: message.prUrl || "",
          screenshot: message.screenshot || "",
        }))}
        streamText={waiting ? "Cloud Agent is working…" : busy ? "Assistant is thinking…" : ""}
        error={error}
        prUrl={session?.git?.prUrl || ""}
        agentUrl={session?.url || ""}
        attachShot={attachShot}
        input={draft}
        busy={busy}
        emptyHint="Ask for a fix. Discuss for an immediate reply, or send it to the Cloud Agent to open a pull request."
        panelStorageKey={PANEL_KEY}
        onOpenChange={setOpen}
        onRefresh={() => refreshStatus().catch(() => {})}
        onNew={() => { setSession(null); saveStoredSession(null); onClear?.(); }}
        onSelectSession={() => {}}
        onAttachShot={setAttachShot}
        onInput={setDraft}
        onSend={onSend}
      />
      <DiscussAgentModeBar mode={mode} onModeChange={setMode} />
    </>
  );
}

export function buildInitialChatSession({ agentId, runId, name, url, prompt, status }) {
  if (!agentId) return null;
  return {
    agentId,
    runId: runId || null,
    name: name || "Cloud Agent",
    url: url || (agentId ? `https://cursor.com/agents/${agentId}` : null),
    status: status || "ACTIVE",
    runStatus: "CREATING",
    messages: prompt
      ? [{
        id: `user-initial-${Date.now()}`,
        role: "user",
        kind: "agent",
        text: prompt,
        at: new Date().toISOString(),
      }]
      : [],
    startedAt: new Date().toISOString(),
  };
}
