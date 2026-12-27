const KEY = 'pq_flow_v1';
const HIDDEN_KEY = 'pq_flow_hidden_at';
const HIDDEN_TTL_MS = 30 * 60 * 1000;
let lastSerialized = '';

export function saveFlow(state) {
  try {
    const json = JSON.stringify(state);
    if (json === lastSerialized) return;
    lastSerialized = json;
    window.sessionStorage.setItem(KEY, json);
  } catch {}
}

export function loadFlow() {
  try {
    const raw = window.sessionStorage.getItem(KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function clearFlow() {
  lastSerialized = '';
  try { window.sessionStorage.removeItem(KEY); } catch {}
  try { window.sessionStorage.removeItem(HIDDEN_KEY); } catch {}
}

// App-switch resume: remember when the tab went to the background (wallet app
// opened, tab discarded). The browser reloading a hidden tab on return leaves
// this marker behind, so boot resumes the saved flow; a manual reload happens
// while the tab is visible (no marker) and shows the landing page instead.
export function markFlowHidden() {
  try { window.sessionStorage.setItem(HIDDEN_KEY, String(Date.now())); } catch {}
}

export function clearFlowHidden() {
  try { window.sessionStorage.removeItem(HIDDEN_KEY); } catch {}
}

export function consumeFlowHidden(ttlMs = HIDDEN_TTL_MS) {
  try {
    const raw = window.sessionStorage.getItem(HIDDEN_KEY);
    if (!raw) return false;
    window.sessionStorage.removeItem(HIDDEN_KEY);
    const at = Number(raw);
    return Number.isFinite(at) && Date.now() - at <= ttlMs;
  } catch {
    return false;
  }
}
