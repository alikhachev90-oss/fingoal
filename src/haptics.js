// A tiny tap under the finger on every button, like the phone's own UI.
//
// Android: the Vibration API with a pulse too short to read as buzzing — just
// a tick. iOS Safari has no Vibration API, but since iOS 18 toggling a native
// `<input type="checkbox" switch>` plays the system's selection tick, so a
// hidden one is flipped through its label on each tap.

const TARGET = 'button, a[href], [role="button"], [role="tab"], [role="switch"], [role="menuitem"], summary, label, select'

let iosLabel = null
function iosTick() {
  if (!iosLabel) {
    const input = document.createElement('input')
    input.type = 'checkbox'
    input.setAttribute('switch', '')
    input.id = 'haptic-switch'
    iosLabel = document.createElement('label')
    iosLabel.htmlFor = input.id
    iosLabel.setAttribute('aria-hidden', 'true')
    for (const el of [input, iosLabel]) {
      el.style.cssText = 'position:fixed;width:1px;height:1px;opacity:0;pointer-events:none;left:-9px;top:-9px'
      el.tabIndex = -1
    }
    document.body.append(input, iosLabel)
  }
  // Flipping the switch must not steal focus from a field being typed in.
  const active = document.activeElement
  iosLabel.click()
  if (active && active !== document.body && active !== iosLabel && typeof active.focus === 'function') {
    active.focus({ preventScroll: true })
  }
}

// Settings, per device: vibration on by default, the click sound off.
export function getTapPrefs() {
  try {
    return { vibe: localStorage.getItem('tap_vibe') !== '0', sound: localStorage.getItem('tap_sound') === '1' }
  } catch {
    return { vibe: true, sound: false }
  }
}
export function setTapPref(key, on) {
  try { localStorage.setItem(key === 'vibe' ? 'tap_vibe' : 'tap_sound', on ? '1' : '0') } catch { /* private mode */ }
}

// A short soft "tick", made on the spot (no sound file to download).
let audio = null
function clickSound() {
  const AC = window.AudioContext || window.webkitAudioContext
  if (!AC) return
  audio ||= new AC()
  if (audio.state === 'suspended') audio.resume()
  const now = audio.currentTime
  const osc = audio.createOscillator()
  const gain = audio.createGain()
  osc.type = 'triangle'
  osc.frequency.setValueAtTime(1800, now)
  osc.frequency.exponentialRampToValueAtTime(600, now + 0.03)
  gain.gain.setValueAtTime(0.12, now)
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.05)
  osc.connect(gain).connect(audio.destination)
  osc.start(now)
  osc.stop(now + 0.06)
}

let last = 0
export function haptic({ force = false } = {}) {
  // A label forwards its click to its input; one tap, one tick.
  const now = performance.now()
  if (now - last < 60) return
  last = now
  const prefs = getTapPrefs()
  if (prefs.vibe || force) {
    try {
      if (typeof navigator.vibrate === 'function') navigator.vibrate(10)
      else iosTick()
    } catch {
      // No haptics on this device — nothing to do.
    }
  }
  if (prefs.sound) {
    try { clickSound() } catch { /* no audio */ }
  }
}

export function installHaptics() {
  document.addEventListener(
    'click',
    (e) => {
      // Our own hidden switch clicking itself must not tick again.
      if (!e.isTrusted) return
      // Tapping into a text field is not a button press — and on iOS the
      // hidden switch would take focus away, so the keyboard never opened.
      if (e.target?.closest?.('input, textarea, select, [contenteditable]')) return
      const el = e.target?.closest?.(TARGET)
      if (!el || el.disabled || el.getAttribute('aria-disabled') === 'true') return
      if (el.tagName === 'LABEL' && el.querySelector('input:not([type=checkbox]):not([type=radio]), textarea, select')) return
      if (el.closest('[data-no-haptic]')) return
      haptic()
    },
    true,
  )
}
