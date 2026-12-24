import { useState } from 'react'
import { ChevronDown } from 'lucide-react'

// A section that opens and closes with a tap on its title, and stays the way
// the person left it (per device). Open by default unless told otherwise.
export default function Fold({ id, title, right, defaultOpen = true, children, className = '' }) {
  const key = `fold_${id}`
  const [open, setOpen] = useState(() => {
    try {
      const v = localStorage.getItem(key)
      return v === null ? defaultOpen : v === '1'
    } catch {
      return defaultOpen
    }
  })
  function toggle() {
    const next = !open
    setOpen(next)
    try { localStorage.setItem(key, next ? '1' : '0') } catch { /* private mode */ }
  }
  return (
    <section className={`glass rounded-[18px] ${className}`}>
      <button type="button" onClick={toggle} aria-expanded={open} className="w-full flex items-center gap-2 px-4 py-3 text-left">
        <span className="flex-1 min-w-0 text-sm font-semibold truncate">{title}</span>
        {right && <span className="text-xs text-muted shrink-0">{right}</span>}
        <ChevronDown size={16} className={`text-muted shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && <div className="px-4 pb-4">{children}</div>}
    </section>
  )
}
