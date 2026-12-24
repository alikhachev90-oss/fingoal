import crypto from 'node:crypto'
import { Configuration, PlaidApi, PlaidEnvironments } from 'plaid'
import { createClient } from '@supabase/supabase-js'
import webpush from 'web-push'
import { mapPlaidTransaction } from '../../src/lib/plaidCategoryMap.js'
import { computeSafeToSpendToday, deriveMonthlyIncome } from '../../src/lib/finance.js'
import { formatMoney } from '../../src/lib/money.js'
import { tr } from '../../src/lib/tr.js'
import { descriptorKey } from '../../src/lib/bankDescriptor.js'
import { categoryTree } from '../../src/lib/categories.js'
import Anthropic from '@anthropic-ai/sdk'

// Server side of bank linking. Env: PLAID_CLIENT_ID, PLAID_SECRET, PLAID_ENV
// ("sandbox" | "production"), plus the Supabase and push keys already set.
// Bank access tokens never reach the phone: they live in the bank_items table
// (row-level security on, no policies — only this server can read it),
// encrypted with AES-256-GCM under a key derived from the service-role key.

export function plaidConfigured() {
  return Boolean(process.env.PLAID_CLIENT_ID && process.env.PLAID_SECRET)
}

export function getPlaid() {
  const env = process.env.PLAID_ENV === 'production' ? PlaidEnvironments.production : PlaidEnvironments.sandbox
  return new PlaidApi(new Configuration({
    basePath: env,
    baseOptions: { headers: { 'PLAID-CLIENT-ID': process.env.PLAID_CLIENT_ID, 'PLAID-SECRET': process.env.PLAID_SECRET } },
  }))
}

export function getSupabase() {
  return createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
}

export async function authUser(req, supabase) {
  const token = (req.headers.authorization || '').replace(/^Bearer /, '')
  if (!token) return null
  const { data } = await supabase.auth.getUser(token)
  return data?.user || null
}

// ------------------------------------------------------------ token crypto
function tokenKey() {
  return Buffer.from(crypto.hkdfSync('sha256', process.env.SUPABASE_SERVICE_ROLE_KEY, 'finterio', 'plaid-access-token-v1', 32))
}

export function encryptToken(plain) {
  const iv = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv('aes-256-gcm', tokenKey(), iv)
  const enc = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()])
  return ['v1', iv.toString('base64'), cipher.getAuthTag().toString('base64'), enc.toString('base64')].join('.')
}

export function decryptToken(blob) {
  const [, iv, tag, enc] = String(blob).split('.')
  const decipher = crypto.createDecipheriv('aes-256-gcm', tokenKey(), Buffer.from(iv, 'base64'))
  decipher.setAuthTag(Buffer.from(tag, 'base64'))
  return Buffer.concat([decipher.update(Buffer.from(enc, 'base64')), decipher.final()]).toString('utf8')
}

// A bank linked while the app ran in Sandbox can't be used once it runs in
// Production (and the other way round): its token belongs to the other world.
export function tokenEnvMismatch(blob) {
  try {
    const isSandboxToken = decryptToken(blob).startsWith('access-sandbox')
    return isSandboxToken !== (process.env.PLAID_ENV !== 'production')
  } catch {
    return true
  }
}

// Plaid errors carry a body; log the code, never the access token.
export function plaidErrorInfo(err) {
  const d = err?.response?.data
  return d ? { error_code: d.error_code, error_type: d.error_type, message: d.error_message } : { message: String(err?.message || err) }
}

// ----------------------------------------------------------- accounts
// One app account per bank account, so balances and the spending's "from
// which card" work like for anything logged by hand.
export async function ensureAppAccounts(supabase, item, plaidAccounts) {
  const map = { ...(item.accounts || {}) }
  for (const a of plaidAccounts) {
    if (map[a.account_id]) continue
    const type = a.type === 'credit' ? 'credit' : 'debit'
    const name = `${item.institution_name || a.name || 'Bank'}${a.mask ? ` ••${a.mask}` : ''}`
    const { data, error } = await supabase.from('accounts').insert({ user_id: item.user_id, context: item.context || 'personal', name, type }).select().single()
    if (!error && data) map[a.account_id] = data.id
  }
  return map
}

// What the bank itself says is on each account (accounts/get returns the
// balance Plaid already holds, at no extra cost). Best-effort: a failure here
// never stops the transactions from saving.
export async function refreshBalances(supabase, plaid, item, accessToken) {
  try {
    const { data } = await plaid.accountsGet({ access_token: accessToken })
    const at = new Date().toISOString()
    await Promise.all((data.accounts || []).map((a) => {
      const id = (item.accounts || {})[a.account_id]
      if (!id || a.balances?.current == null) return null
      return supabase.from('accounts').update({
        bank_balance: a.balances.current,
        bank_available: a.balances.available ?? null,
        balance_at: at,
      }).eq('id', id).eq('user_id', item.user_id)
    }))
  } catch {
    // keep last known balance
  }
}

// ------------------------------------------------------------ sync
// Pulls everything new for one bank connection and writes it as ordinary
// transactions. A pending charge becomes the posted one in place (no
// duplicate, no second push). Returns the rows that are new to the person.
export async function syncItem(supabase, plaid, item) {
  const accessToken = decryptToken(item.access_token_enc)
  const firstSync = !item.cursor
  let cursor = item.cursor || undefined
  const added = []
  const modified = []
  const removed = []
  // If the bank's data changes mid-way, Plaid asks to start the whole
  // pagination over from the cursor we began with.
  const startCursor = cursor
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      for (let guard = 0; guard < 40; guard++) {
        const { data } = await plaid.transactionsSync({ access_token: accessToken, cursor, count: 250 })
        added.push(...data.added)
        modified.push(...data.modified)
        removed.push(...data.removed)
        cursor = data.next_cursor
        if (!data.has_more) break
      }
      break
    } catch (err) {
      if (err?.response?.data?.error_code !== 'TRANSACTIONS_SYNC_MUTATION_DURING_PAGINATION' || attempt === 2) throw err
      added.length = 0
      modified.length = 0
      removed.length = 0
      cursor = startCursor
    }
  }

  const accounts = item.accounts || {}
  // What the person already taught us about places ("SQ *JOES CF" = bread).
  const [{ data: u }, { data: ruleRows }] = added.length
    ? await Promise.all([
      supabase.auth.admin.getUserById(item.user_id),
      supabase.from('merchant_rules').select('*').eq('user_id', item.user_id),
    ])
    : [{ data: null }, { data: [] }]
  const meta = u?.user?.user_metadata || {}
  const rules = Object.fromEntries((ruleRows || []).map((r) => [r.place_key, r]))
  const mappedRows = []
  for (const raw of added) {
    const m = mapPlaidTransaction(raw)
    if (!m) continue
    const rule = rules[descriptorKey(m.bank_name)]
    if (rule && m.group !== 'income' && rule.group !== 'income') {
      Object.assign(m, { comment: rule.comment || m.comment, group: rule.group, category_key: rule.category_key, sub: rule.sub || null, unclear: false })
    }
    // "This place is work": Lowe's materials, a client's Zelle.
    if (rule?.context) m.context = rule.context
    if (rule?.context && m.group === 'income' && rule.comment) m.comment = rule.comment
    mappedRows.push({ raw, m })
  }
  // Ones still unclear: let the AI read the bank's shorthand first, so the
  // person mostly just confirms instead of typing.
  await aiDecode(mappedRows.filter(({ m }) => m.unclear && m.group !== 'income').map(({ m }) => m), meta.lang || 'ru')

  const fresh = []
  const plain = []
  for (const { raw, m } of mappedRows) {
    const row = {
      user_id: item.user_id,
      context: m.context || item.context || 'personal',
      amount: m.amount,
      date: m.date,
      comment: m.comment,
      group: m.group,
      category_key: m.category_key,
      sub: m.sub,
      account_id: accounts[raw.account_id] || null,
      external_id: m.external_id,
      bank_name: m.bank_name || null,
      needs_review: Boolean(m.unclear && m.group !== 'income'),
    }
    if (raw.pending_transaction_id) {
      // The pending charge became the posted one. If the person already said
      // what it was, keep their words and category — only the numbers change.
      const base = { amount: row.amount, date: row.date, account_id: row.account_id, external_id: row.external_id }
      const { data: was, error: upErr } = await supabase.from('transactions').update(base).eq('user_id', item.user_id).eq('external_id', raw.pending_transaction_id).select('id,needs_review')
      if (upErr) throw new Error(`save_failed: ${upErr.message}`)
      if (was?.length) {
        if (was[0].needs_review) {
          await supabase.from('transactions').update({ comment: row.comment, group: row.group, category_key: row.category_key, sub: row.sub, bank_name: row.bank_name, needs_review: row.needs_review }).eq('id', was[0].id)
        }
        continue
      }
    }
    plain.push({ row, pending: m.pending })
  }
  // Everything else in a few big writes — one request per row ran past the
  // function's time limit on a first sync with two months of history.
  for (let i = 0; i < plain.length; i += 200) {
    const chunk = plain.slice(i, i + 200)
    const { data: ins, error: insErr } = await supabase.from('transactions')
      .upsert(chunk.map((c) => c.row), { onConflict: 'user_id,external_id', ignoreDuplicates: true })
      .select('external_id')
    // A failed write must not move the cursor on, or the operation is lost:
    // stop here, and the next sync gets the same batch again.
    if (insErr) throw new Error(`save_failed: ${insErr.message}`)
    const insertedIds = new Set((ins || []).map((r) => r.external_id))
    for (const c of chunk) if (insertedIds.has(c.row.external_id)) fresh.push({ ...c.row, pending: c.pending })
  }
  for (const raw of modified) {
    const m = mapPlaidTransaction(raw)
    if (!m) continue
    await supabase.from('transactions').update({ amount: m.amount, date: m.date }).eq('user_id', item.user_id).eq('external_id', raw.transaction_id)
    // Category and name only while the person hasn't sorted it out themselves.
    await supabase.from('transactions').update({ comment: m.comment, group: m.group, category_key: m.category_key, sub: m.sub }).eq('user_id', item.user_id).eq('external_id', raw.transaction_id).eq('needs_review', true)
  }
  const removedIds = removed.map((r) => r.transaction_id).filter(Boolean)
  if (removedIds.length) await supabase.from('transactions').delete().eq('user_id', item.user_id).in('external_id', removedIds)

  await refreshBalances(supabase, plaid, item, accessToken)
  await supabase.from('bank_items').update({ cursor, last_synced_at: new Date().toISOString(), status: 'ok' }).eq('item_id', item.item_id)
  item.cursor = cursor
  // The first sync brings back weeks of history — no push for each of those.
  return firstSync ? [] : fresh
}

// ------------------------------------------------------------ AI decode
// One short request for a whole batch: "SQ *JOES CF 4412, $6.20" → "Joe's
// Coffee — кофейня", plus the category. Best-effort: no key, a slow answer or
// anything odd just leaves the rows as they were.
const AI_MODEL = 'claude-haiku-5-5'
const LANG_NAMES = { ru: 'Russian', en: 'English', es: 'Spanish', fr: 'French' }

export async function aiDecode(rows, lang) {
  if (!rows.length || !process.env.ANTHROPIC_API_KEY) return
  const tree = categoryTree()
  const allowed = []
  for (const group of ['needs', 'wants', 'savings']) for (const c of tree[group] || []) allowed.push(`${group}:${c.key}`)
  const client = new Anthropic({ timeout: 15000, maxRetries: 0 })
  const batches = []
  for (let i = 0; i < Math.min(rows.length, 80); i += 20) batches.push(rows.slice(i, i + 20))
  await Promise.all(batches.map(async (batch) => {
    const list = batch.map((r, i) => `${i}. "${r.bank_name || r.comment}" — $${Number(r.amount).toFixed(2)}`).join('\n')
    try {
      const msg = await client.messages.create({
        model: AI_MODEL,
        max_tokens: 4000,
        messages: [{
          role: 'user',
          content: `These are US bank card statement lines (cryptic merchant descriptors). For each, say in plain ${LANG_NAMES[lang] || 'Russian'} what the place most likely is, in 2–5 words (e.g. "Joe's Coffee — кофейня", "Walmart — супермаркет", "Zelle — перевод Константину"), and pick the best category from this list: ${allowed.join(', ')}.\nIf you genuinely can't tell, use what = "" and category = "".\nAnswer with a JSON array only, no other text: [{"i":0,"what":"...","category":"group:key"}]\n\n${list}`,
        }],
      })
      const text = (msg.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('')
      // One object at a time, so a cut-off answer still yields what came through.
      for (const part of text.match(/\{[^{}]*\}/g) || []) {
        let g
        try { g = JSON.parse(part) } catch { continue }
        const r = batch[Number(g.i)]
        if (!r) continue
        if (typeof g.what === 'string' && g.what.trim()) r.comment = g.what.trim().slice(0, 80)
        if (allowed.includes(g.category)) {
          const [group, key] = g.category.split(':')
          r.group = group
          r.category_key = key
          r.sub = null
        }
      }
    } catch (err) {
      console.error('ai decode', String(err?.message || err).slice(0, 160))
    }
  }))
}

// ------------------------------------------------------------ push
export function localDay(tz) {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: tz || 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
  } catch {
    return new Date().toISOString().slice(0, 10)
  }
}

// A push for each new charge or income, with what's left of today's limit —
// the same math as "Safe to spend today" on the home screen.
export async function notifyNewTransactions(supabase, userId, allRows) {
  if (!allRows.length) return 0
  const { data: u } = await supabase.auth.admin.getUserById(userId)
  const meta = u?.user?.user_metadata || {}
  // Plaid delivers weeks of history in a later batch after linking; a push
  // is only for something that just happened, not for last month's coffee.
  const [cy, cm, cd] = localDay(meta.tz).split('-').map(Number)
  const cutoff = new Date(Date.UTC(cy, cm - 1, cd - 3)).toISOString().slice(0, 10)
  const rows = allRows.filter((r) => String(r.date) >= cutoff)
  if (!rows.length) return 0
  const subs = Array.isArray(meta.push_subs) ? meta.push_subs : []
  if (!subs.length || !process.env.PUSH_VAPID_PRIVATE_KEY) {
    await supabase.auth.admin.updateUserById(userId, { user_metadata: { ...meta, last_tx_push: { at: new Date().toISOString(), rows: rows.length, devices: subs.length, sent: 0, error: subs.length ? 'no_vapid_key' : 'no_devices' } } })
    return 0
  }
  const lang = meta.lang || 'ru'
  const currency = meta.currency || 'USD'
  const money = (n) => formatMoney(n, currency, lang, { decimals: true })
  const day = localDay(meta.tz)

  // Today's limit from the month so far.
  const since = `${day.slice(0, 7)}-01`
  const [{ data: monthTx }, { data: settings }, { data: older }] = await Promise.all([
    supabase.from('transactions').select('*').eq('user_id', userId).eq('context', 'personal').gte('date', since),
    supabase.from('context_settings').select('*').eq('user_id', userId).eq('context', 'personal').maybeSingle(),
    supabase.from('transactions').select('amount,date,group').eq('user_id', userId).eq('context', 'personal').eq('group', 'income').gte('date', new Date(Date.now() - 120 * 86400000).toISOString().slice(0, 10)),
  ])
  const tx = monthTx || []
  const sum = (list) => list.reduce((s, t) => s + Number(t.amount || 0), 0)
  const [y, mo, d] = day.split('-').map(Number)
  const today = new Date(y, mo - 1, d)
  const income = deriveMonthlyIncome(older || [], today)
  const needs = Object.values(settings?.needs_budget || {}).reduce((s, v) => s + (Number(v) || 0), 0)
  const wantsBefore = sum(tx.filter((t) => t.group === 'wants' && t.date < day))
  const wantsToday = sum(tx.filter((t) => t.group === 'wants' && t.date === day))
  const rate = Number.isFinite(Number(meta.save_rate)) ? Number(meta.save_rate) : 5
  const limit = income > 0
    ? computeSafeToSpendToday(income, needs, wantsBefore, today, {
      needsSpent: sum(tx.filter((t) => t.group === 'needs')),
      savingsReserve: Math.max((income * rate) / 100, sum(tx.filter((t) => t.group === 'savings'))),
    }).safePerDay
    : null
  const leftToday = limit === null ? null : limit - wantsToday

  webpush.setVapidDetails('mailto:a.likhachev90@gmail.com', process.env.VITE_VAPID_PUBLIC_KEY, process.env.PUSH_VAPID_PRIVATE_KEY)
  let sent = 0
  let lastError = null
  const dead = new Set()
  for (const r of rows.slice(-5)) {
    const isIncome = r.group === 'income'
    const title = `${isIncome ? '+' : '−'}${money(r.amount)}${r.comment ? ` · ${r.comment}` : ''}`
    const guessed = r.comment && r.comment !== r.bank_name
    const ask = !r.needs_review
      ? ''
      : guessed
        ? tr(lang, { ru: 'Это верно? Если нет — нажми и напиши, что купил, разложу сам. ', en: 'Is that right? If not, tap and say what it was — I’ll sort it. ', es: '¿Es correcto? Si no, toca y di qué fue: lo clasifico yo. ', fr: 'C’est bien ça ? Sinon, touche et dis ce que c’était — je classe. ' })
        : tr(lang, { ru: 'Что это было? Нажми и напиши — разложу по категориям. ', en: 'What was this? Tap and say — I’ll file it. ', es: '¿Qué fue esto? Toca y dímelo: lo clasifico. ', fr: 'C’était quoi ? Touche et dis-le — je classe. ' })
    const body = ask + (isIncome
      ? tr(lang, { ru: 'Пришли деньги — «сначала себе» отложи сразу.', en: 'Money came in — pay yourself first right away.', es: 'Entró dinero: págate primero ahora mismo.', fr: 'De l’argent est arrivé — paie-toi d’abord tout de suite.' })
      : leftToday === null
        ? tr(lang, { ru: 'Записано автоматически.', en: 'Logged automatically.', es: 'Registrado automáticamente.', fr: 'Noté automatiquement.' })
        : leftToday >= 0
          ? tr(lang, { ru: `На сегодня осталось ${money(leftToday)}.`, en: `${money(leftToday)} left for today.`, es: `Te quedan ${money(leftToday)} para hoy.`, fr: `Il reste ${money(leftToday)} pour aujourd’hui.` })
          : tr(lang, { ru: `Сверх лимита на сегодня на ${money(-leftToday)}.`, en: `${money(-leftToday)} over today’s limit.`, es: `${money(-leftToday)} por encima del límite de hoy.`, fr: `${money(-leftToday)} au-dessus de la limite du jour.` }))
    const payload = JSON.stringify({ title, body, tag: `tx_${r.external_id}`, url: r.needs_review ? '/review' : '/dashboard' })
    await Promise.allSettled(subs.map(async (s) => {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 3600, urgency: 'high' })
        sent += 1
      } catch (err) {
        lastError = `${err.statusCode || ''} ${String(err.body || err.message || '').slice(0, 80)}`.trim()
        if (err.statusCode === 404 || err.statusCode === 410) dead.add(s.endpoint)
      }
    }))
  }
  // Keep the outcome on the account so the Bank screen's diagnostics can show it.
  const outcome = { at: new Date().toISOString(), rows: rows.length, devices: subs.length, sent, dead: dead.size, error: lastError }
  {
    const { data: again } = await supabase.auth.admin.getUserById(userId)
    const latest = again?.user?.user_metadata || meta
    await supabase.auth.admin.updateUserById(userId, { user_metadata: { ...latest, last_tx_push: outcome } })
  }
  if (dead.size) {
    const { data: again } = await supabase.auth.admin.getUserById(userId)
    const latest = again?.user?.user_metadata || meta
    await supabase.auth.admin.updateUserById(userId, { user_metadata: { ...latest, push_subs: (latest.push_subs || []).filter((s) => !dead.has(s.endpoint)) } })
  }
  return sent
}
