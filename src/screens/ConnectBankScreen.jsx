import { useEffect, useState, useCallback } from 'react'
import { usePlaidLink } from 'react-plaid-link'
import { Landmark, RefreshCw, ShieldCheck, Trash2 } from 'lucide-react'
import TopBar from '../components/TopBar'
import ConfirmDialog from '../components/ConfirmDialog'
import { Card, Button, IconCircle } from '../components/UI'
import { useApp } from '../context/AppContext'
import { createLinkToken, exchangePublicToken, listBankItems, removeBankItem, syncBanks, markBankLinked, sandboxTestPurchase, bankBackendStatus, bankDebug } from '../lib/plaidSync'

// Link a bank card: Plaid's own window opens, the person signs in on the
// bank's side, and from then on transactions arrive by themselves.
export default function ConnectBankScreen() {
  const { t, lang } = useApp()
  const [items, setItems] = useState(null)
  const [linkToken, setLinkToken] = useState(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  const [sandbox, setSandbox] = useState(false)
  const [confirmRemove, setConfirmRemove] = useState(null)
  const [debug, setDebug] = useState(null)
  const refresh = useCallback(() => {
    bankDebug().then(setDebug).catch((e) => setDebug({ error: e.message }))
    return listBankItems().then(setItems).catch(() => setItems([]))
  }, [])
  useEffect(() => { refresh() }, [refresh])
  useEffect(() => { bankBackendStatus().then((s) => setSandbox(s?.env === 'sandbox')) }, [])

  async function testPurchase() {
    setError('')
    setBusy(true)
    try {
      const r = await sandboxTestPurchase()
      setMessage(`${t('bank.testSent')}${r?.institution ? ` (${r.institution})` : ''}`)
    } catch (e) {
      setError(`${t('bank.testFailed')} (${e.message})`)
      setBusy(false)
      return
    }
    // Don't rely on Plaid's webhook alone: pull it ourselves a few times.
    for (const wait of [15000, 30000, 45000]) {
      await new Promise((r) => setTimeout(r, wait))
      try {
        const r = await syncBanks()
        if (r.errors?.length) { setError(`${t('bank.error')} (${r.errors[0].error_code || r.errors[0].message})`); break }
        if (r.added > 0) { setMessage(t('bank.synced', { n: r.added })); break }
      } catch { /* try again */ }
    }
    await refresh()
    setBusy(false)
  }

  async function start() {
    setError('')
    setMessage('')
    setBusy(true)
    try {
      setLinkToken(await createLinkToken(lang))
    } catch (e) {
      setError(e.message === 'plaid_not_configured' ? t('bank.notConfigured') : `${t('bank.error')} (${e.message})`)
      setBusy(false)
    }
  }

  const onSuccess = useCallback(async (publicToken, metadata) => {
    try {
      await exchangePublicToken(publicToken, metadata?.institution?.name)
      markBankLinked()
      setMessage(t('bank.linked'))
      await refresh()
    } catch (e) {
      setError(`${t('bank.error')} (${e.message})`)
    } finally {
      setBusy(false)
      setLinkToken(null)
    }
  }, [refresh, t])

  const onExit = useCallback(() => { setBusy(false); setLinkToken(null) }, [])
  const { open, ready } = usePlaidLink({ token: linkToken, onSuccess, onExit })
  useEffect(() => { if (linkToken && ready) open() }, [linkToken, ready, open])

  async function syncNow() {
    setError('')
    setBusy(true)
    try {
      const r = await syncBanks()
      if (r.errors?.length) setError(`${t('bank.error')} (${r.errors[0].error_code || r.errors[0].message})`)
      else setMessage(t('bank.synced', { n: r.added }))
      await refresh()
    } catch {
      setError(t('bank.error'))
    } finally {
      setBusy(false)
    }
  }

  async function remove(item) {
    setError('')
    setBusy(true)
    try {
      await removeBankItem(item.item_id)
      await refresh()
    } catch (e) {
      setError(`${t('bank.error')} (${e.message})`)
    } finally {
      setBusy(false)
      setConfirmRemove(null)
    }
  }

  return (
    <div className="flex flex-col min-h-[100svh] max-w-app mx-auto w-full">
      <TopBar title={t('bank.title')} subtitle={t('bank.subtitle')} />
      <div className="flex-1 px-4 py-4 space-y-3">
        <Card className="!p-4 space-y-2.5">
          <div className="flex items-center gap-2.5">
            <IconCircle icon={ShieldCheck} className="bg-savings/10 text-savings" size={36} iconSize={16} />
            <p className="font-semibold text-sm">{t('bank.safeTitle')}</p>
          </div>
          <p className="text-xs text-muted leading-relaxed">{t('bank.safeBody')}</p>
        </Card>

        {(items || []).map((item) => (
          <Card key={item.item_id} className="!p-4 space-y-2">
            <div className="flex items-center gap-2.5">
              <IconCircle icon={Landmark} className="bg-primary/10 text-primary" size={36} iconSize={16} />
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-sm truncate">{item.institution_name || t('bank.bank')}</p>
                <p className="text-xs text-muted">
                  {item.status === 'login_required' ? t('bank.relogin') : String(item.status || '').startsWith('error') ? item.status : t('bank.accounts', { n: item.accounts })}
                  {item.last_synced_at ? ` · ${new Date(item.last_synced_at).toLocaleString(lang)}` : ''}
                </p>
              </div>
              <button type="button" onClick={() => setConfirmRemove(item)} disabled={busy} aria-label={t('common.delete')} className="text-muted p-2"><Trash2 size={16} /></button>
            </div>
          </Card>
        ))}

        <Button type="button" icon={Landmark} disabled={busy} onClick={start}>{(items || []).length ? t('bank.addAnother') : t('bank.connect')}</Button>
        {(items || []).length > 0 && (
          <Button type="button" variant="secondary" icon={RefreshCw} disabled={busy} onClick={syncNow}>{t('bank.syncNow')}</Button>
        )}
        {sandbox && (items || []).length > 0 && (
          <Button type="button" variant="secondary" disabled={busy} onClick={testPurchase}>{t('bank.testPurchase')}</Button>
        )}
        {message && <p className="text-xs text-savings">{message}</p>}
        {debug && new URLSearchParams(window.location.search).has('debug') && (
          <p className="text-[11px] text-muted leading-relaxed break-words">
            {debug.error
              ? `diag: ${debug.error}`
              : `diag: ${debug.env} · banks ${debug.items?.length || 0} (${(debug.items || []).map((i) => `${i.institution || '?'}: ${i.status}${i.synced ? '' : ', not synced'}`).join('; ')}) · imported ${debug.imported} · push devices ${debug.push_devices}${debug.last_push ? ` · last push ${new Date(debug.last_push.at).toLocaleTimeString(lang)}: sent ${debug.last_push.sent}/${debug.last_push.devices}${debug.last_push.error ? ` (${debug.last_push.error})` : ''}` : ' · no push yet'}${debug.latest?.length ? ` · last: ${debug.latest.map((x) => `${x.date} ${x.amount} ${x.comment || ''}`).join(' | ')}` : ''}`}
          </p>
        )}
        {error && <p className="text-xs text-wants">{error}</p>}
      </div>
      {confirmRemove && (
        <ConfirmDialog
          message={t('bank.removeConfirm', { bank: confirmRemove.institution_name || t('bank.bank') })}
          confirmLabel={t('bank.remove')}
          busy={busy}
          onConfirm={() => remove(confirmRemove)}
          onCancel={() => setConfirmRemove(null)}
        />
      )}
    </div>
  )
}
