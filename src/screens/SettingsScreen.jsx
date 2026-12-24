import { useEffect, useState } from 'react'
import { Sun, Moon, MonitorSmartphone, Bell, RotateCcw, Trash2, LogOut, Mail, Info, Share2, Landmark, Download } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import TopBar from '../components/TopBar'
import { Card, Button, Input } from '../components/UI'
import { useApp } from '../context/AppContext'
import { LANGUAGES } from '../i18n/strings'
import { requestNotificationPermission } from '../lib/reminders'
import { resetTour } from '../lib/tours'
import { syncServerReminders } from '../lib/serverReminders'
import { enablePushNotifications, disablePushNotifications, isPushEnabled, pushSupported } from '../lib/pushNotifications'
import { pushBackendEnabled } from '../lib/pushClient'
import { BACKGROUNDS } from '../lib/backgrounds'
import ConfirmDialog from '../components/ConfirmDialog'
import { getTapPrefs, setTapPref } from '../haptics'
import CountrySelect from '../components/CountrySelect'
import * as db from '../lib/db'
import { supabaseEnabled } from '../lib/supabaseClient'

const FEEDBACK_EMAIL = 'a.likhachev90@gmail.com'
const TOUR_SCREENS = ['dashboard', 'entry', 'goals', 'insights', 'lessons', 'debts', 'coach']

export default function SettingsScreen() {
  const navigate = useNavigate()
  const { user, setUser, context, theme, setTheme, lang, setLang, background, setBackground, t, signOut, updateProfile } = useApp()
  // Evening summary: on by default at 21:00, stored on the account for the server.
  const digest = { on: true, time: '21:00', ...(user?.user_metadata?.digest || {}) }
  async function saveDigest(patch) {
    setUser(await db.saveUserMeta(user.id, { digest: { ...digest, ...patch } }))
  }
  const [shareCopied, setShareCopied] = useState(false)
  const [notifStatus, setNotifStatus] = useState(typeof Notification !== 'undefined' ? Notification.permission : 'unsupported')
  const [toursReset, setToursReset] = useState(false)
  const [confirmingReset, setConfirmingReset] = useState(false)
  const [resetting, setResetting] = useState(false)
  const [resetError, setResetError] = useState('')
  const [pushOn, setPushOn] = useState(false)
  const [pushBusy, setPushBusy] = useState(false)
  const [pushError, setPushError] = useState(null)
  const [name, setName] = useState(user?.user_metadata?.full_name || '')
  const [nameSaving, setNameSaving] = useState(false)
  const [nameSaved, setNameSaved] = useState(false)

  useEffect(() => {
    setName(user?.user_metadata?.full_name || '')
  }, [user])

  async function saveName() {
    setNameSaving(true)
    try {
      await updateProfile({ name: name.trim() })
      setNameSaved(true)
      setTimeout(() => setNameSaved(false), 2500)
    } finally {
      setNameSaving(false)
    }
  }

  useEffect(() => {
    if (typeof Notification !== 'undefined') setNotifStatus(Notification.permission)
    isPushEnabled().then(setPushOn)
  }, [])

  async function enableNotifications() {
    const result = await requestNotificationPermission()
    setNotifStatus(result)
  }

  async function togglePush() {
    setPushBusy(true)
    setPushError(null)
    try {
      if (pushOn) {
        await disablePushNotifications()
        setPushOn(false)
        syncServerReminders(user)
      } else {
        const result = await enablePushNotifications()
        if (result.ok) {
          setPushOn(true)
          syncServerReminders(user)
        }
        else setPushError(result.reason)
      }
    } finally {
      setPushBusy(false)
    }
  }

  function replayTours() {
    TOUR_SCREENS.forEach((s) => resetTour(user.id, context, s))
    setToursReset(true)
    setTimeout(() => setToursReset(false), 3500)
  }

  // The phone's own share sheet (WhatsApp, Telegram, SMS…); where there
  // isn't one, the link is copied instead.
  async function shareApp() {
    const url = window.location.origin
    const text = t('settings.shareText')
    if (navigator.share) {
      try { await navigator.share({ text, url }) } catch { /* closed the sheet */ }
      return
    }
    try {
      await navigator.clipboard.writeText(`${text} ${url}`)
      setShareCopied(true)
      setTimeout(() => setShareCopied(false), 2500)
    } catch { /* clipboard blocked */ }
  }

  function openFeedback() {
    const subject = encodeURIComponent(t('feedback.subject'))
    const body = encodeURIComponent(`\n\n---\n${t('feedback.metaUser')}: ${user?.email}\n${t('feedback.metaContext')}: ${context}\n${t('feedback.metaLang')}: ${lang}`)
    window.location.href = `mailto:${FEEDBACK_EMAIL}?subject=${subject}&body=${body}`
  }

  // Your data is yours: one tap gives every transaction as a CSV any
  // spreadsheet opens. Losing years of history is a top reason people
  // abandon money apps.
  async function exportCsv() {
    const rows = await db.listTransactions(user.id, context).catch(() => [])
    const cols = ['date', 'amount', 'group', 'category_key', 'sub', 'comment', 'account_id']
    const esc = (v) => {
      const str = v == null ? '' : String(v)
      return /[",\n;]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str
    }
    const csv = [cols.join(','), ...(rows || []).map((r) => cols.map((c) => esc(r[c])).join(','))].join('\n')
    const url = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `fingoal-${context}-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  async function resetAllData() {
    setResetting(true)
    try {
      // Wipes the rows in the database too — clearing this browser alone
      // meant everything reappeared at the next sign-in.
      await db.deleteAllUserData(user.id)
      localStorage.clear()
      await signOut()
      window.location.href = '/auth'
    } catch {
      setResetting(false)
      setConfirmingReset(false)
      setResetError(t('settings.resetFailed'))
    }
  }

  const notifLabel =
    notifStatus === 'granted' ? t('settings.notifStatusGranted')
      : notifStatus === 'denied' ? t('settings.notifStatusDenied')
      : t('settings.notifStatusDefault')

  return (
    <div className="screen-settings flex flex-col min-h-[100svh] max-w-app mx-auto w-full">
      <TopBar title={t('settings.title')} />
      <div className="flex-1 px-4 py-4 space-y-3">

        <Card className="!p-3.5">
          <CountrySelect />
        </Card>

        <Card className="!p-3.5 space-y-2.5">
          <p className="text-xs font-bold tracking-wide text-muted uppercase flex items-center gap-1.5"><Landmark size={13} /> {t('settings.bank')}</p>
          <Button variant="secondary" onClick={() => navigate('/bank')} type="button">{t('settings.bankBtn')}</Button>
        </Card>

        <Card className="!p-3.5 space-y-3">
          <p className="text-xs font-bold tracking-wide text-muted uppercase">{t('settings.profile')}</p>
          <p className="text-sm font-medium">{user?.email}</p>
          <div className="space-y-1.5">
            <Input
              label={t('settings.nameLabel')}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t('settings.namePlaceholder')}
              className="!font-sans"
            />
            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                type="button"
                className="!w-auto px-4 text-xs"
                onClick={saveName}
                disabled={nameSaving || !name.trim()}
              >
                {nameSaving ? t('common.saving') : t('settings.nameSave')}
              </Button>
              {nameSaved && <span className="text-xs text-savings font-semibold">{t('settings.nameSaved')}</span>}
            </div>
          </div>
        </Card>

        <TapSettings t={t} />

        <Card className="!p-3.5 space-y-3">
          <p className="text-xs font-bold tracking-wide text-muted uppercase">{t('settings.appearance')}</p>
          <div>
            <p className="text-xs text-muted mb-1.5">{t('settings.theme')}</p>
            <div className="segmented-control flex bg-surface2 rounded-lg p-1 border border-border">
              {[
                { key: 'system', label: t('settings.themeSystem'), icon: MonitorSmartphone },
                { key: 'light', label: t('settings.themeLight'), icon: Sun },
                { key: 'dark', label: t('settings.themeDark'), icon: Moon },
              ].map(({ key, label, icon: Icon }) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setTheme(key)}
                  aria-pressed={theme === key}
                  className={`flex-1 flex items-center justify-center gap-1 py-2 rounded-md text-xs font-semibold ${theme === key ? 'segment-active text-primary' : 'text-muted'}`}
                >
                  <Icon size={13} /> {label}
                </button>
              ))}
            </div>
          </div>
          <div>
            <p className="text-xs text-muted mb-1.5">{t('settings.language')}</p>
            <div className="flex gap-1.5 flex-wrap">
              {LANGUAGES.map((l) => (
                <button
                  key={l.code}
                  type="button"
                  onClick={() => setLang(l.code)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${lang === l.code ? 'bg-primary text-onprimary border-primary' : 'bg-surface2 border-border text-muted'}`}
                >
                  {l.label}
                </button>
              ))}
            </div>
          </div>
          <div>
            <p className="text-xs text-muted mb-0.5">{t('settings.background')}</p>
            <p className="text-[11px] text-muted/80 mb-1.5">{t('settings.backgroundNote')}</p>
            <div className="grid grid-cols-3 gap-2">
              {BACKGROUNDS.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => setBackground(b.id)}
                  aria-label={b.label[lang] || b.label.en || b.label.ru}
                  aria-pressed={background === b.id}
                  className={`relative aspect-square rounded-xl border-2 overflow-hidden transition-all ${
                    background === b.id ? 'border-primary scale-[1.03]' : 'border-border/60'
                  }`}
                >
                  <span className="absolute inset-0 bg-[rgb(24,26,29)]" />
                  <span className="absolute inset-0" style={{ background: b.css }} />
                  <span className="absolute left-3 right-3 top-3 h-8 rounded-lg border border-white/20 bg-white/10" />
                  <span className="absolute left-3 top-14 w-8 h-2 rounded-full" style={{ background: b.accent }} />
                  <span className="absolute inset-x-0 bottom-0 px-1 py-2 text-[11px] font-medium bg-black/25 text-center leading-tight" style={{ color: '#fff' }}>
                    {b.label[lang] || b.label.en || b.label.ru}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </Card>

        <Card className="!p-3.5 space-y-2.5">
          <p className="text-xs font-bold tracking-wide text-muted uppercase flex items-center gap-1.5"><Bell size={13} /> {t('settings.notifications')}</p>
          <div className="flex items-center justify-between gap-2 text-sm">
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" className="w-4 h-4 accent-primary" checked={digest.on} onChange={(e) => saveDigest({ on: e.target.checked })} />
              {t('settings.digest')}
            </label>
            {digest.on && (
              <input type="time" value={digest.time} onChange={(e) => e.target.value && saveDigest({ time: e.target.value })} className="bg-surface2 border border-border rounded-lg px-2 py-1 text-xs outline-none focus:border-primary" />
            )}
          </div>
          <p className="text-[11px] text-muted leading-relaxed -mt-1">{t('settings.digestNote')}</p>
          {pushBackendEnabled && pushSupported() ? (
            <>
              <p className="text-sm">{notifLabel}</p>
              <p className="text-[11px] text-muted leading-relaxed">{t('settings.pushNote')}</p>
              <Button variant={pushOn ? 'secondary' : 'primary'} onClick={togglePush} disabled={pushBusy} type="button">
                {pushBusy ? t('common.saving') : pushOn ? t('settings.pushDisable') : t('settings.pushEnable')}
              </Button>
              {pushError === 'denied' && <p className="text-xs text-wants">{t('settings.pushDenied')}</p>}
              {pushError === 'save_failed' && <p className="text-xs text-wants">{t('settings.pushSaveFailed')}</p>}
              {pushError === 'failed' && <p className="text-xs text-wants">{t('settings.pushFailed')}</p>}
            </>
          ) : (
            <>
              <div className="flex items-center justify-between">
                <p className="text-sm">{notifLabel}</p>
                {notifStatus !== 'granted' && notifStatus !== 'unsupported' && (
                  <Button className="!w-auto px-3 text-xs" onClick={enableNotifications} type="button">{t('settings.notifEnable')}</Button>
                )}
              </div>
              <p className="text-[11px] text-muted leading-relaxed">{t('settings.notifNote')}</p>
              <p className="text-xs text-muted bg-surface2 rounded-lg px-2.5 py-2">
                {!pushBackendEnabled ? t('settings.pushNotConfigured') : t('settings.pushUnsupported')}
              </p>
            </>
          )}
        </Card>

        <Card className="!p-3.5 space-y-2.5">
          <p className="text-xs font-bold tracking-wide text-muted uppercase flex items-center gap-1.5"><RotateCcw size={13} /> {t('settings.replayTours')}</p>
          <Button variant="secondary" onClick={replayTours} type="button">{t('settings.replayToursBtn')}</Button>
          {toursReset && <p className="text-xs text-savings">{t('settings.replayToursDone')}</p>}
        </Card>

        <Card className="!p-3.5 space-y-2.5">
          <p className="text-xs font-bold tracking-wide text-muted uppercase flex items-center gap-1.5"><Mail size={13} /> {t('settings.feedback')}</p>
          <Button variant="secondary" onClick={openFeedback} type="button">{t('settings.feedbackBtn')}</Button>
        </Card>

        <Card className="!p-3.5 space-y-2.5">
          <p className="text-xs font-bold tracking-wide text-muted uppercase flex items-center gap-1.5"><Share2 size={13} /> {t('settings.share')}</p>
          <Button variant="secondary" onClick={shareApp} type="button">{t('settings.shareBtn')}</Button>
          {shareCopied && <p className="text-xs text-savings">{t('settings.shareCopied')}</p>}
        </Card>

        <Card className="!p-3.5 space-y-2.5">
          <p className="text-xs font-bold tracking-wide text-muted uppercase">{t('settings.data')}</p>
          {/* Telling a cloud-synced user their finances never leave the browser
              is simply untrue — say which one it actually is. */}
          <p className="text-xs text-muted leading-relaxed">{t(supabaseEnabled ? 'settings.dataNoteCloud' : 'settings.dataNote')}</p>
          <Button variant="secondary" onClick={exportCsv} type="button">
            <span className="inline-flex items-center gap-1.5"><Download size={14} /> {t('settings.exportCsv')}</span>
          </Button>
          <Button variant="secondary" onClick={signOut} type="button">
            <span className="inline-flex items-center gap-1.5"><LogOut size={14} /> {t('settings.signOut')}</span>
          </Button>
          <Button variant="danger" onClick={() => { setResetError(''); setConfirmingReset(true) }} type="button">
            <span className="inline-flex items-center gap-1.5"><Trash2 size={14} /> {t('settings.resetData')}</span>
          </Button>
          {resetError && <p className="text-xs text-danger">{resetError}</p>}
        </Card>

        {confirmingReset && (
          <ConfirmDialog
            message={t('settings.resetConfirm')}
            confirmLabel={t('settings.resetData')}
            busy={resetting}
            onConfirm={resetAllData}
            onCancel={() => setConfirmingReset(false)}
          />
        )}

        <Card className="!p-3.5 space-y-1.5">
          <p className="text-xs font-bold tracking-wide text-muted uppercase flex items-center gap-1.5"><Info size={13} /> {t('settings.about')}</p>
          <p className="text-xs text-muted leading-relaxed">{t('settings.aboutBody')}</p>
        </Card>
      </div>
    </div>
  )
}

// Feedback on every tap: a short vibration and/or a soft click sound.
function TapSettings({ t }) {
  const [prefs, setPrefs] = useState(getTapPrefs)
  function flip(key) {
    const on = !prefs[key]
    setTapPref(key, on)
    setPrefs({ ...prefs, [key]: on })
  }
  return (
    <Card className="!p-3.5 space-y-2.5">
      <p className="text-xs font-bold tracking-wide text-muted uppercase">{t('settings.tapTitle')}</p>
      {[['vibe', t('settings.tapVibe')], ['sound', t('settings.tapSound')]].map(([key, label]) => (
        <label key={key} className="flex items-center justify-between gap-3 text-sm py-1">
          <span>{label}</span>
          <input type="checkbox" role="switch" checked={prefs[key]} onChange={() => flip(key)} className="w-5 h-5 accent-[rgb(var(--color-primary))]" />
        </label>
      ))}
      <p className="text-[11px] text-muted leading-relaxed">{t('settings.tapNote')}</p>
    </Card>
  )
}
