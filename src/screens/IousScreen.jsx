import { useEffect, useState } from 'react'
import { HandCoins, Plus, Check } from 'lucide-react'
import TopBar from '../components/TopBar'
import { Card, Button, Input, EmptyState } from '../components/UI'
import ConfirmDialog from '../components/ConfirmDialog'
import { useApp } from '../context/AppContext'
import * as db from '../lib/db'
import { useDataVersion } from '../lib/useDataVersion'
import { daysBetween, todayLocal } from '../lib/bills'
import { fmtMoney } from '../lib/money'

const newForm = (direction) => ({ id: null, direction, who: '', amount: '', note: '', date: todayLocal(), due_date: '' })

function addDays(ymd, n) {
  const [y, m, d] = ymd.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d + n))
  return dt.toISOString().slice(0, 10)
}

// Money between people, outside the bank: $50 borrowed from a friend, or a
// client who owes for finished work and pays net-30 from the invoice date.
// Each one has a "by when", and the server pushes on that day.
export default function IousScreen() {
  const { user, context, t, lang } = useApp()
  const version = useDataVersion()
  const [items, setItems] = useState(null)
  const [tab, setTab] = useState('owed')
  const [form, setForm] = useState(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [deleting, setDeleting] = useState(null)
  const [showSettled, setShowSettled] = useState(false)
  const today = todayLocal()

  useEffect(() => {
    if (!user) return
    db.listIous(user.id, context).then(setItems).catch(() => setItems([]))
  }, [user, context, version])

  const open = (items || []).filter((x) => !x.settled_at)
  const settled = (items || []).filter((x) => x.settled_at && x.direction === tab)
  const owedTotal = open.filter((x) => x.direction === 'owed').reduce((s, x) => s + Number(x.amount || 0), 0)
  const oweTotal = open.filter((x) => x.direction === 'owe').reduce((s, x) => s + Number(x.amount || 0), 0)
  const list = open
    .filter((x) => x.direction === tab)
    .sort((a, b) => String(a.due_date || '9999').localeCompare(String(b.due_date || '9999')))

  async function save(e) {
    e.preventDefault()
    const amount = Number(String(form.amount).replace(',', '.'))
    if (!form.who.trim() || !(amount > 0)) { setError(t('ious.invalid')); return }
    setSaving(true)
    setError('')
    try {
      await db.saveIou(user.id, context, {
        ...(form.id ? { id: form.id } : {}),
        direction: form.direction,
        who: form.who.trim().slice(0, 60),
        amount,
        note: form.note.trim().slice(0, 120) || null,
        date: form.date || today,
        due_date: form.due_date || null,
      })
      setTab(form.direction)
      setForm(null)
    } catch (err) {
      setError(`${t('bills.error')} (${err.message})`)
    } finally {
      setSaving(false)
    }
  }

  async function settle(item, done = true) {
    await db.saveIou(user.id, context, { id: item.id, settled_at: done ? new Date().toISOString() : null }).catch((err) => setError(err.message))
  }

  function dueText(item) {
    if (!item.due_date) return t('ious.noDue')
    const n = daysBetween(today, item.due_date)
    if (n < 0) return t('ious.late', { n: -n })
    if (n === 0) return t('ious.dueToday')
    return t('ious.dueIn', { n, date: new Date(`${item.due_date}T12:00:00`).toLocaleDateString(lang, { day: 'numeric', month: 'short' }) })
  }

  return (
    <div className="flex flex-col min-h-[100svh] max-w-app mx-auto w-full">
      <TopBar title={t('ious.title')} subtitle={t('ious.subtitle')} />
      <div className="flex-1 px-4 py-4 space-y-3">
        <div className="grid grid-cols-2 gap-2">
          {['owed', 'owe'].map((dir) => (
            <button key={dir} type="button" onClick={() => setTab(dir)}
              className={`glass rounded-2xl p-3 text-left transition-colors ${tab === dir ? 'border-primary/60 bg-primary/10' : ''}`}>
              <p className="text-xs text-muted">{t(`ious.tab_${dir}`)}</p>
              <p className={`text-lg font-semibold font-num mt-0.5 ${dir === 'owed' ? 'text-savings' : 'text-wants'}`}>{fmtMoney(dir === 'owed' ? owedTotal : oweTotal)}</p>
            </button>
          ))}
        </div>

        {items === null && <p className="text-sm text-muted text-center py-10">{t('common.loading')}</p>}
        {items && list.length === 0 && !form && <EmptyState icon={HandCoins} title={t(`ious.empty_${tab}`)} subtitle={t('ious.emptyBody')} />}

        {list.map((item) => {
          const late = item.due_date && item.due_date < today
          return (
            <Card key={item.id} className="!p-4 space-y-3">
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-sm truncate">{item.who}</p>
                  {item.note && <p className="text-xs text-muted truncate">{item.note}</p>}
                  <p className={`text-xs mt-1 ${late ? 'text-wants font-medium' : 'text-muted'}`}>{dueText(item)}</p>
                </div>
                <div className="text-right shrink-0">
                  <p className={`font-semibold font-num ${item.direction === 'owed' ? 'text-savings' : 'text-wants'}`}>{fmtMoney(item.amount)}</p>
                  <button type="button" className="text-xs text-primary py-1.5" onClick={() => { setError(''); setForm({ ...newForm(item.direction), ...item, amount: String(item.amount), note: item.note || '', due_date: item.due_date || '' }) }}>{t('goals.edit')}</button>
                </div>
              </div>
              <Button type="button" variant="secondary" icon={Check} onClick={() => settle(item)}>{t(item.direction === 'owed' ? 'ious.gotBack' : 'ious.paidBack')}</Button>
            </Card>
          )
        })}

        {form ? (
          <Card className="!p-4">
            <form onSubmit={save} className="space-y-3">
              <div className="grid grid-cols-2 gap-1.5">
                {['owed', 'owe'].map((dir) => (
                  <button key={dir} type="button" onClick={() => setForm((f) => ({ ...f, direction: dir }))}
                    className={`text-xs py-2.5 rounded-xl border ${form.direction === dir ? 'border-primary bg-primary/15' : 'border-white/10 text-muted'}`}>
                    {t(`ious.dir_${dir}`)}
                  </button>
                ))}
              </div>
              <Input label={t(form.direction === 'owed' ? 'ious.whoOwed' : 'ious.whoOwe')} value={form.who} onChange={(e) => setForm((f) => ({ ...f, who: e.target.value }))} required maxLength={60} />
              <Input label={t('ious.amount')} type="number" min="0.01" step="0.01" inputMode="decimal" value={form.amount} onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value }))} required />
              <Input label={t('ious.note')} placeholder={t('ious.notePlaceholder')} value={form.note} onChange={(e) => setForm((f) => ({ ...f, note: e.target.value }))} maxLength={120} />
              <div className="grid grid-cols-2 gap-2">
                <Input label={t('ious.date')} type="date" value={form.date} onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))} />
                <Input label={t('ious.due')} type="date" value={form.due_date} onChange={(e) => setForm((f) => ({ ...f, due_date: e.target.value }))} />
              </div>
              <div className="flex flex-wrap gap-1.5">
                {[7, 14, 30, 45].map((n) => (
                  <button key={n} type="button" onClick={() => setForm((f) => ({ ...f, due_date: addDays(f.date || today, n) }))}
                    className="text-xs px-3 py-1.5 rounded-full border border-white/10 text-muted">
                    {t('ious.plusDays', { n })}
                  </button>
                ))}
              </div>
              {error && <p className="text-xs text-wants">{error}</p>}
              <div className="flex gap-2">
                <Button type="button" variant="secondary" onClick={() => setForm(null)}>{t('common.cancel')}</Button>
                <Button type="submit" disabled={saving}>{saving ? t('common.saving') : t('common.save')}</Button>
              </div>
              {form.id && (
                <button type="button" className="text-xs text-wants w-full py-2" onClick={() => setDeleting(form)}>{t('common.delete')}</button>
              )}
            </form>
          </Card>
        ) : (
          <Button type="button" icon={Plus} onClick={() => { setError(''); setForm(newForm(tab)) }}>{t(`ious.add_${tab}`)}</Button>
        )}

        {settled.length > 0 && (
          <Card className="!p-4 space-y-2">
            <button type="button" className="w-full text-left text-sm font-semibold" onClick={() => setShowSettled((v) => !v)}>
              {t('ious.settledTitle', { n: settled.length })} {showSettled ? '−' : '+'}
            </button>
            {showSettled && settled.map((item) => (
              <div key={item.id} className="bg-surface2 rounded-xl px-3 py-2 flex items-center gap-2">
                <div className="min-w-0 flex-1">
                  <p className="text-sm truncate">{item.who} · <span className="font-num">{fmtMoney(item.amount)}</span></p>
                  <p className="text-[11px] text-muted">{new Date(item.settled_at).toLocaleDateString(lang, { day: 'numeric', month: 'short', year: 'numeric' })}</p>
                </div>
                <button type="button" className="text-[11px] text-muted py-2" onClick={() => settle(item, false)}>{t('goals.reopen')}</button>
              </div>
            ))}
          </Card>
        )}
        <p className="text-[11px] text-muted leading-relaxed px-1">{t('ious.pushNote')}</p>
      </div>
      {deleting && (
        <ConfirmDialog
          message={t('ious.deleteConfirm', { who: deleting.who })}
          confirmLabel={t('common.delete')}
          onConfirm={async () => { await db.deleteIou(user.id, deleting.id).catch(() => {}); setDeleting(null); setForm(null) }}
          onCancel={() => setDeleting(null)}
        />
      )}
    </div>
  )
}
