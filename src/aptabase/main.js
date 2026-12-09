const { app, net } = require("electron");
const { newSessionId } = require("./lib/session");

const EVENT_URL = "https://eu.aptabase.com/api/v0/event";
const APP_KEY = "A-EU-5850138901";
const SESSION_TIMEOUT_MS = 60 * 60 * 1000;
const MAX_PENDING_EVENTS = 32;
const events = new Set(["app_started", "new_login", "play_anime"]);

const queue = [];
let enabled = false;
let activeRequest;
let sessionId;
let lastEventAt = 0;

function setAnalyticsEnabled(value) {
  if (enabled === value) return;
  enabled = value;
  if (enabled) {
    lastEventAt = 0;
  } else {
    queue.length = 0;
    activeRequest?.abort();
  }
}

function trackEvent(eventName) {
  if (!enabled || !events.has(eventName) || queue.length >= MAX_PENDING_EVENTS) return;
  queue.push(eventName);
  void sendEvents();
}

async function sendEvents() {
  if (!app.isReady() || activeRequest) return;
  while (enabled && queue.length > 0) {
    const eventName = queue.shift();
    const now = Date.now();
    if (now - lastEventAt >= SESSION_TIMEOUT_MS) sessionId = newSessionId();
    lastEventAt = now;

    activeRequest = new AbortController();
    try {
      const response = await net.fetch(EVENT_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json", "App-Key": APP_KEY },
        credentials: "omit",
        redirect: "error",
        signal: AbortSignal.any([activeRequest.signal, AbortSignal.timeout(8000)]),
        body: JSON.stringify({
          timestamp: new Date(now).toISOString(),
          sessionId,
          eventName,
          systemProps: {
            isDebug: !app.isPackaged,
            osName: { win32: "Windows", darwin: "macOS", linux: "Linux" }[process.platform] ?? "Other",
            appVersion: app.getVersion(),
          },
          props: {},
        }),
      });
      if (!response.ok) console.warn("[Analytics] HTTP", response.status);
      await response.body?.cancel();
    } catch {
      if (!activeRequest.signal.aborted) console.warn("[Analytics] Request failed");
    } finally {
      activeRequest = undefined;
    }
  }
}

app.whenReady().then(sendEvents);
module.exports = { setAnalyticsEnabled, trackEvent };
