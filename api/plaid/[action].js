import { getPlaid, getSupabase, authUser, plaidConfigured, encryptToken, decryptToken, ensureAppAccounts, syncItem, notifyNewTransactions, plaidErrorInfo, localDay, tokenEnvMismatch, aiDecode } from './_lib.js'

const STALE_ENV_STATUS = 'error: test bank from another mode — remove it and link again'

function parseBody(req) {
  if (typeof req.body !== 'string') return req.body || {}
  try { return JSON.parse(req.body || '{}') } catch { return {} }
}

// One function for all bank-linking calls (keeps the Vercel function count low):
//   POST /api/plaid/link-token  → token to open Plaid Link on the phone
//   POST /api/plaid/exchange    → save a new bank connection, first sync
//   POST /api/plaid/sync        → pull new transactions now
//   POST /api/plaid/items       → the person's connected banks (no secrets)
//   POST /api/plaid/remove      → disconnect a bank
//   POST /api/plaid/webhook     → Plaid says there is something new
//   POST /api/plaid/sandbox-test → sandbox only: add a fake purchase to test the push
//   GET  /api/plaid/status      → is the backend configured (health check)
const PLAID_LANGS = ['en', 'es', 'fr']

export default async function handler(req, res) {
  const action = req.query?.action
  if (action === 'status') {
    return res.status(200).json({ ok: true, configured: plaidConfigured(), env: process.env.PLAID_ENV === 'production' ? 'production' : 'sandbox' })
  }
  if (req.method !== 'POST') return res.status(405).json({ error: 'method_not_allowed' })
  if (!plaidConfigured()) return res.status(503).json({ error: 'plaid_not_configured' })

  const supabase = getSupabase()
  const plaid = getPlaid()

  // Webhooks are not trusted beyond the item id: all they can do is make us
  // fetch from Plaid with our own token, which is harmless.
  if (action === 'webhook') {
    const body = parseBody(req)
    const { data: item } = await supabase.from('bank_items').select('*').eq('item_id', String(body.item_id || '')).maybeSingle()
    if (!item || tokenEnvMismatch(item.access_token_enc)) return res.status(200).json({ ok: true, ignored: true })
    try {
      if (body.webhook_type === 'TRANSACTIONS') {
        const fresh = await syncItem(supabase, plaid, item)
        await notifyNewTransactions(supabase, item.user_id, fresh)
      } else if (body.webhook_type === 'ITEM' && body.error) {
        await supabase.from('bank_items').update({ status: body.error.error_code === 'ITEM_LOGIN_REQUIRED' ? 'login_required' : 'error' }).eq('item_id', item.item_id)
      }
    } catch (err) {
      const info = plaidErrorInfo(err)
      await supabase.from('bank_items').update({ status: `error: ${(info.error_code || info.message || '').slice(0, 120)}` }).eq('item_id', item.item_id)
      console.error('plaid webhook', info)
    }
    return res.status(200).json({ ok: true })
  }

  const user = await authUser(req, supabase)
  if (!user) return res.status(401).json({ error: 'unauthorized' })
  const body = parseBody(req)

  try {
    if (action === 'link-token') {
      const lang = PLAID_LANGS.includes(body.lang) ? body.lang : 'en'
      const host = req.headers['x-forwarded-host'] || req.headers.host
      const { data } = await plaid.linkTokenCreate({
        user: { client_user_id: user.id },
        client_name: 'Finterio',
        products: ['transactions'],
        transactions: { days_requested: 60 },
        country_codes: ['US'],
        language: lang,
        webhook: `https://${host}/api/plaid/webhook`,
      })
      return res.status(200).json({ link_token: data.link_token })
    }

    if (action === 'exchange') {
      if (!body.public_token) return res.status(400).json({ error: 'missing_public_token' })
      const { data: ex } = await plaid.itemPublicTokenExchange({ public_token: body.public_token })
      const item = {
        item_id: ex.item_id,
        user_id: user.id,
        context: 'personal',
        access_token_enc: encryptToken(ex.access_token),
        institution_name: String(body.institution_name || '').slice(0, 80) || null,
        accounts: {},
        status: 'ok',
      }
      const { data: acc } = await plaid.accountsGet({ access_token: ex.access_token })
      item.accounts = await ensureAppAccounts(supabase, item, acc.accounts || [])
      const { error } = await supabase.from('bank_items').upsert(item, { onConflict: 'item_id' })
      if (error) return res.status(500).json({ error: 'save_failed', detail: error.message })
      // The first sync often finds nothing yet — Plaid sends a webhook when the history is ready.
      await syncItem(supabase, plaid, { ...item, cursor: null }).catch(() => {})
      return res.status(200).json({ ok: true, item_id: ex.item_id, accounts: (acc.accounts || []).length })
    }

    if (action === 'sync') {
      const { data: items } = await supabase.from('bank_items').select('*').eq('user_id', user.id)
      let added = 0
      const errors = []
      for (const item of items || []) {
        if (tokenEnvMismatch(item.access_token_enc)) {
          // Don't call Plaid with it (that's an error every time) — just
          // tell the person to remove it.
          if (item.status !== STALE_ENV_STATUS) await supabase.from('bank_items').update({ status: STALE_ENV_STATUS }).eq('item_id', item.item_id)
          continue
        }
        try {
          if (process.env.PLAID_ENV !== 'production') {
            await plaid.transactionsRefresh({ access_token: decryptToken(item.access_token_enc) }).catch(() => {})
          }
          const fresh = await syncItem(supabase, plaid, item)
          added += fresh.length
          await notifyNewTransactions(supabase, user.id, fresh)
        } catch (err) {
          const info = plaidErrorInfo(err)
          const status = info.error_code === 'ITEM_LOGIN_REQUIRED' ? 'login_required' : `error: ${(info.error_code || info.message || '').slice(0, 120)}`
          await supabase.from('bank_items').update({ status }).eq('item_id', item.item_id)
          errors.push({ institution: item.institution_name, ...info })
          console.error('plaid sync', info)
        }
      }
      return res.status(200).json({ ok: errors.length === 0, added, errors })
    }

    // One-time clean-up of lines imported before the review rules got
    // smarter: stores Plaid did name leave the list, the rest get an AI guess
    // to confirm. Runs once per account.
    if (action === 'tidy-review') {
      const meta = user.user_metadata || {}
      if (meta.review_tidied_v1) return res.status(200).json({ ok: true, skipped: true })
      const { data: rows } = await supabase.from('transactions').select('id,amount,comment,bank_name,group,category_key,sub').eq('user_id', user.id).eq('needs_review', true).limit(400)
      const cryptic = /\d|^(purchase|checkcard|mobile purchase|pos |debit|zelle)|des:|\*/i
      const clear = []
      const unclear = []
      for (const r of rows || []) {
        const named = r.comment && r.bank_name && r.comment !== r.bank_name
        if (named || !cryptic.test(r.bank_name || r.comment || '')) clear.push(r.id)
        else unclear.push(r)
      }
      if (clear.length) await supabase.from('transactions').update({ needs_review: false }).eq('user_id', user.id).in('id', clear)
      await aiDecode(unclear, meta.lang || 'ru')
      await Promise.all(unclear.map((r) => supabase.from('transactions').update({ comment: r.comment, group: r.group, category_key: r.category_key, sub: r.sub }).eq('id', r.id)))
      const { data: u } = await supabase.auth.admin.getUserById(user.id)
      await supabase.auth.admin.updateUserById(user.id, { user_metadata: { ...(u?.user?.user_metadata || meta), review_tidied_v1: true } })
      return res.status(200).json({ ok: true, cleared: clear.length, decoded: unclear.length })
    }

    if (action === 'items') {
      const { data: items } = await supabase.from('bank_items').select('item_id,institution_name,status,last_synced_at,created_at,accounts').eq('user_id', user.id)
      return res.status(200).json({ items: (items || []).map((i) => ({ ...i, accounts: Object.keys(i.accounts || {}).length })) })
    }

    // Sandbox only: Plaid adds a made-up purchase to the linked test bank and
    // then sends its webhook, so the per-transaction push can be tried for
    // real. Works for banks linked with the user_transactions_dynamic login.
    if (action === 'sandbox-test') {
      if (process.env.PLAID_ENV === 'production') return res.status(403).json({ error: 'sandbox_only' })
      const { data: items } = await supabase.from('bank_items').select('*').eq('user_id', user.id).order('created_at', { ascending: false })
      if (!items?.length) return res.status(404).json({ error: 'no_bank' })
      // The person's own date (a US evening is already tomorrow in UTC).
      const day = localDay(user.user_metadata?.tz)
      // Newest bank first; only banks linked with the user_transactions_dynamic
      // test login accept made-up purchases, so try each until one does.
      let lastErr = null
      for (const item of items) {
        if (tokenEnvMismatch(item.access_token_enc)) continue
        const accessToken = decryptToken(item.access_token_enc)
        try {
          await plaid.sandboxTransactionsCreate({
            access_token: accessToken,
            transactions: [{ date_transacted: day, date_posted: day, amount: 7.45, description: 'Starbucks test', iso_currency_code: 'USD' }],
          })
          // Make Plaid publish it right away instead of on its own schedule.
          await plaid.transactionsRefresh({ access_token: accessToken }).catch(() => {})
          return res.status(200).json({ ok: true, institution: item.institution_name })
        } catch (err) {
          lastErr = plaidErrorInfo(err)
        }
      }
      return res.status(400).json({ error: 'sandbox_test_failed', detail: lastErr })
    }

    // What the server knows about this person's bank links — for the
    // diagnostics line on the Bank screen (no secrets).
    if (action === 'debug') {
      const { data: items } = await supabase.from('bank_items').select('item_id,institution_name,status,cursor,last_synced_at,accounts').eq('user_id', user.id)
      const { count } = await supabase.from('transactions').select('id', { count: 'exact', head: true }).eq('user_id', user.id).not('external_id', 'is', null)
      const { data: latest } = await supabase.from('transactions').select('date,amount,comment,group').eq('user_id', user.id).not('external_id', 'is', null).order('created_at', { ascending: false }).limit(3)
      const { data: u } = await supabase.auth.admin.getUserById(user.id)
      return res.status(200).json({
        env: process.env.PLAID_ENV === 'production' ? 'production' : 'sandbox',
        items: (items || []).map((i) => ({ institution: i.institution_name, status: i.status, synced: Boolean(i.cursor), last_synced_at: i.last_synced_at, accounts: Object.keys(i.accounts || {}).length })),
        imported: count || 0,
        latest: latest || [],
        push_devices: (u?.user?.user_metadata?.push_subs || []).length,
        last_push: u?.user?.user_metadata?.last_tx_push || null,
      })
    }

    if (action === 'remove') {
      const { data: item } = await supabase.from('bank_items').select('*').eq('user_id', user.id).eq('item_id', String(body.item_id || '')).maybeSingle()
      if (!item) return res.status(404).json({ error: 'not_found' })
      const accessToken = decryptToken(item.access_token_enc)
      await plaid.itemRemove({ access_token: accessToken }).catch(() => {})
      // A test (sandbox) bank's operations are made up: they go with it.
      // A real bank's history stays unless the person asks to delete it.
      const wipe = accessToken.startsWith('access-sandbox') || body.delete_data === true
      const accountIds = Object.values(item.accounts || {})
      if (wipe && accountIds.length) {
        await supabase.from('transactions').delete().eq('user_id', user.id).in('account_id', accountIds)
        await supabase.from('accounts').delete().eq('user_id', user.id).in('id', accountIds)
      }
      await supabase.from('bank_items').delete().eq('item_id', item.item_id)
      return res.status(200).json({ ok: true, wiped: wipe })
    }

    return res.status(404).json({ error: 'unknown_action' })
  } catch (err) {
    const info = plaidErrorInfo(err)
    console.error('plaid', action, info)
    return res.status(500).json({ error: 'plaid_error', detail: info })
  }
}
