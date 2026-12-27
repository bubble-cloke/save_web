// Fetch helpers with hard timeouts so a slow backend never parks the funnel.

export function timedSignal(ms) {
  if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
    return AbortSignal.timeout(ms)
  }
  const ctrl = new AbortController()
  const id = setTimeout(() => {
    try { ctrl.abort() } catch {}
  }, ms)
  // Node keeps timers referenced; unref so tests can exit cleanly.
  if (id && typeof id.unref === 'function') id.unref()
  return ctrl.signal
}

export function apiFetch(url, { timeoutMs = 10000, ...opts } = {}) {
  return fetch(url, { ...opts, signal: opts.signal || timedSignal(timeoutMs) })
}

export function apiTimeoutError() {
  const err = new Error('The request timed out. Please try again.')
  err.name = 'TimeoutError'
  return err
}
