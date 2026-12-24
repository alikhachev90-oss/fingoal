import { supabase, supabaseEnabled } from './supabaseClient'
import { notifyChange } from './db'

// Talks to /api/plaid/* with the person's own session. The bank's access
// token never comes to the phone — the server keeps it, encrypted.
async function call(action, body) {
  if (!supabaseEnabled) throw new Error('backend_off')
  const { data } = await supabase.auth.getSession()
  const res = await fetch(`/api/plaid/${action}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data?.session?.access_token || ''}` },
    body: JSON.stringify(body || {}),
  })
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(json?.error || `request_failed_${res.status}`)
  return json
}

export const createLinkToken = (lang) => call('link-token', { lang }).then((d) => d.link_token)
export const exchangePublicToken = (publicToken, institutionName) => call('exchange', { public_token: publicToken, institution_name: institutionName })
export const listBankItems = () => call('items').then((d) => d.items || [])
export const removeBankItem = (itemId) => call('remove', { item_id: itemId })
export const sandboxTestPurchase = () => call('sandbox-test')
export const bankDebug = () => call('debug')
export const tidyReview = () => call('tidy-review')
export const bankBackendStatus = () => fetch('/api/plaid/status').then((r) => r.json()).catch(() => ({}))

const LAST_SYNC_KEY = 'fintera_bank_last_sync'

// Pull new bank transactions now (the server also does this on its own when
// the bank sends news). Lets the screens refresh when something came in.
export async function syncBanks() {
  const result = await call('sync')
  try { localStorage.setItem(LAST_SYNC_KEY, String(Date.now())) } catch { /* ignore */ }
  // The server may have imported operations on its own (bank webhook) since
  // the screens last loaded — let them reload either way.
  notifyChange()
  return result
}

// On opening the app: a quiet sync at most every 15 minutes, only once a bank
// has been linked on this device.
export function syncBanksIfDue() {
  try {
    if (!localStorage.getItem('fintera_bank_linked')) return
    const last = Number(localStorage.getItem(LAST_SYNC_KEY) || 0)
    if (Date.now() - last < 15 * 60 * 1000) return
  } catch { return }
  syncBanks().catch(() => {})
}

export function markBankLinked() {
  try { localStorage.setItem('fintera_bank_linked', '1') } catch { /* ignore */ }
}
