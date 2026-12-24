// An installed app stays loaded for days — reopening it from the home screen
// usually just brings the old page back, so a fresh deploy didn't show up.
// This checks /version.json whenever the app comes back to the foreground
// (and every few minutes while open) and reloads onto the new build.

/* global __BUILD_ID__ */
const CHECK_EVERY_MS = 5 * 60 * 1000

let pending = false

async function newerBuildLive() {
  try {
    const res = await fetch(`/version.json?t=${Date.now()}`, { cache: 'no-store' })
    if (!res.ok) return false
    const { id } = await res.json()
    return Boolean(id) && id !== __BUILD_ID__
  } catch {
    return false // offline — try again next time
  }
}

async function check({ reloadNow }) {
  if (!(await newerBuildLive())) return
  // Coming back to the app: nothing is half-typed yet, reload straight away.
  // While it's in use: wait until it's next backgrounded, never mid-entry.
  if (reloadNow) window.location.reload()
  else pending = true
}

export function installAppUpdate() {
  if (import.meta.env.DEV) return
  // A screen that loads on first visit may still point at the previous
  // build's file, which is gone after a deploy: reload onto the new build
  // (once a minute at most, so a real outage can't loop).
  window.addEventListener('vite:preloadError', (e) => {
    try {
      const last = Number(sessionStorage.getItem('fintera_chunk_reload') || 0)
      if (Date.now() - last < 60000) return
      sessionStorage.setItem('fintera_chunk_reload', String(Date.now()))
    } catch { /* ignore */ }
    e.preventDefault()
    window.location.reload()
  })
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return
    if (pending) return window.location.reload()
    check({ reloadNow: true })
    navigator.serviceWorker?.getRegistration('/sw.js').then((reg) => reg?.update()).catch(() => {})
  })
  // "Back" can bring a page straight out of the browser's memory, old code and
  // all. Check it the moment it's shown again.
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) check({ reloadNow: true })
  })
  setInterval(() => {
    if (document.visibilityState === 'visible') check({ reloadNow: false })
  }, CHECK_EVERY_MS)
}
