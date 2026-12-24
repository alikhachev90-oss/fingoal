import { useEffect, useState } from 'react'
import { CalendarClock, Check, Plus, Bell } from 'lucide-react'
import TopBar from '../components/TopBar'
import { Card, Button, Input, EmptyState } from '../components/UI'
import ConfirmDialog from '../components/ConfirmDialog'
import { useApp } from '../context/AppContext'
import * as db from '../lib/db'
import { useDataVersion } from '../lib/useDataVersion'
import { billStatus, LEAD_OPTIONS, todayLocal } from '../lib/bills'
import { fmtMoney } from '../lib/money'

const emptyForm = { id: null, name: '', amount: '', day: '', lead: [7, 1, 0], time: '10:00' }

// Rent on the 7th, the car on the 12th, insurance at the end of the month —
// each with its own reminders (a week before, the day before, on the day),
// so a payment you'd forgotten still leaves time to find the money.
export default function BillsScreen() {
  const { user, context, t } = useApp()
  const version = useDataVersion()
  const [bills, setBills] = useState(null)
  const [form, setForm] = useState(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [deleting, setDeleting] = useState(null)
  const today = todayLocal()

  useEffect(() => {
    if (!user) return
    db.listBills(user.id, context).then(setBills).catch(() => setBills([]))
  }, [user, context, version])

  async function save(e) {
    e.preventDefault()
    const day = Math.round(Number(form.day))
    const amount = Number(String(form.amount).replace(',', '.'))
    if (!form.name.trim() || !(day >= 1 && day <= 31) || !(amount >= 0)) { setError(t('billsx.invalid')); return }
    setSaving(true)
    setError('')
    try {
      await db.saveBill(user.id, context, {
        ...(form.id ? { id: form.id } : {}),
        name: form.name.trim().slice(0, 60),
        amount,
        day,
        lead_days: [...form.lead].sort((a, b) => b - a),
        remind_time: form.time || '10:00',
      })
      setForm(null)
    } catch (err) {
      setError(`${t('bills.error')} (${err.message})`)
    } finally {
      setSaving(false)
    }
  }

  async function markPaid(bill) {
    const { due } = billStatus(bill, today)
    await db.saveBill(user.id, context, { id: bill.id, paid_for: due.slice(0, 7) }).catch((err) => setError(err.message))
  }

  async function remove(bill) {
    setDeleting(null)
    await db.deleteBill(user.id, bill.id).catch((err) => setError(err.message))
  }

  const rows = (bills || []).map((b) => ({ bill: b, ...billStatus(b, today) })).sort((a, b) => a.daysLeft - b.daysLeft)
  const monthTotal = (bills || []).reduce((s, b) => s + Number(b.amount || 0), 0)

  return (
    <div className="flex flex-col min-h-[100svh] max-w-app mx-auto w-full">
      <TopBar title={t('billsx.title')} subtitle={t('billsx.subtitle')} />
      <div className="flex-1 px-4 py-4 space-y-3">
        {bills === null && <p className="text-sm text-muted text-center py-10">{t('common.loading')}</p>}
        {bills?.length === 0 && !form && <EmptyState icon={CalendarClock} title={t('billsx.emptyTitle')} subtitle={t('billsx.emptyBody')} />}

        {rows.length > 0 && (
          <p className="text-xs text-muted px-1">{t('billsx.monthTotal', { amt: fmtMoney(monthTotal) })}</p>
        )}

        {rows.map(({ bill, due, daysLeft }) => (
          <Card key={bill.id} className="!p-4 space-y-3">
            <div className="flex items-start gap-3">
              <div className={`shrink-0 w-12 h-12 rounded-2xl flex flex-col items-center justify-center ${daysLeft < 0 ? 'bg-wants/15 text-wants' : daysLeft <= 3 ? 'bg-primary/15 text-primary' : 'bg-white/5 text-text'}`}>
                <span className="text-lg font-semibold leading-none font-num">{Number(due.slice(8))}</span>
                <span className="text-[9px] uppercase tracking-wide mt-0.5">{new Date(`${due}T12:00:00`).toLocaleDateString(undefined, { month: 'short' })}</span>
              </div>
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-sm truncate">{bill.name}</p>
                <p className="text-sm font-num">{fmtMoney(bill.amount)}</p>
                <p className={`text-xs mt-0.5 ${daysLeft < 0 ? 'text-wants font-medium' : daysLeft <= 3 ? 'text-primary font-medium' : 'text-muted'}`}>
                  {daysLeft < 0 ? t('billsx.overdue', { n: -daysLeft }) : daysLeft === 0 ? t('billsx.today') : daysLeft === 1 ? t('billsx.tomorrow') : t('billsx.inDays', { n: daysLeft })}
                </p>
              </div>
              <button type="button" className="text-xs text-primary py-2 shrink-0" onClick={() => { setError(''); setForm({ id: bill.id, name: bill.name, amount: String(bill.amount), day: String(bill.day), lead: bill.lead_days || [], time: bill.remind_time || '10:00' }) }}>{t('goals.edit')}</button>
            </div>
            <p className="text-[11px] text-muted flex items-center gap-1.5">
              <Bell size={12} />
              {(bill.lead_days || []).length ? (bill.lead_days || []).map((d) => t(`billsx.lead${d}`)).join(' · ') + ` · ${bill.remind_time || '10:00'}` : t('billsx.noReminders')}
            </p>
            {bill.paid_for && bill.paid_for >= today.slice(0, 7) && daysLeft > 0 ? (
              <div className="flex items-center justify-between text-xs">
                <span className="text-savings font-medium flex items-center gap-1.5"><Check size={14} /> {t('billsx.paidDone')}</span>
                <button type="button" className="text-muted py-2" onClick={() => db.saveBill(user.id, context, { id: bill.id, paid_for: null }).catch((err) => setError(err.message))}>{t('billsx.undo')}</button>
              </div>
            ) : (
              <Button type="button" variant="secondary" icon={Check} onClick={() => markPaid(bill)}>{t('billsx.paid')}</Button>
            )}
          </Card>
        ))}

        {form ? (
          <Card className="!p-4">
            <form onSubmit={save} className="space-y-3">
              <p className="font-semibold">{form.id ? t('billsx.editTitle') : t('billsx.newTitle')}</p>
              <Input label={t('billsx.name')} placeholder={t('billsx.namePlaceholder')} value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} required maxLength={60} />
              <div className="grid grid-cols-2 gap-2">
                <Input label={t('billsx.amount')} type="number" min="0" step="0.01" inputMode="decimal" value={form.amount} onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value }))} required />
                <Input label={t('billsx.day')} type="number" min="1" max="31" inputMode="numeric" value={form.day} onChange={(e) => setForm((f) => ({ ...f, day: e.target.value }))} required />
              </div>
              <div>
                <p className="text-xs font-medium text-muted mb-1.5">{t('billsx.remind')}</p>
                <div className="flex flex-wrap gap-1.5">
                  {LEAD_OPTIONS.map((d) => {
                    const on = form.lead.includes(d)
                    return (
                      <button key={d} type="button"
                        onClick={() => setForm((f) => ({ ...f, lead: on ? f.lead.filter((x) => x !== d) : [...f.lead, d] }))}
                        className={`text-xs px-3 py-2 rounded-full border transition-colors ${on ? 'border-primary bg-primary/15 text-text' : 'border-white/10 text-muted'}`}>
                        {t(`billsx.lead${d}`)}
                      </button>
                    )
                  })}
                </div>
              </div>
              <Input label={t('billsx.time')} type="time" value={form.time} onChange={(e) => setForm((f) => ({ ...f, time: e.target.value }))} />
              {error && <p className="text-xs text-wants">{error}</p>}
              <div className="flex gap-2">
                <Button type="button" variant="secondary" onClick={() => setForm(null)}>{t('common.cancel')}</Button>
                <Button type="submit" disabled={saving}>{saving ? t('common.saving') : t('common.save')}</Button>
              </div>
              {form.id && (
                <button type="button" className="text-xs text-wants w-full py-2" onClick={() => setDeleting((bills || []).find((b) => b.id === form.id))}>{t('common.delete')}</button>
              )}
            </form>
          </Card>
        ) : (
          <Button type="button" icon={Plus} onClick={() => { setError(''); setForm(emptyForm) }}>{t('billsx.add')}</Button>
        )}
        {!form && error && <p className="text-xs text-wants">{error}</p>}
        <p className="text-[11px] text-muted leading-relaxed px-1">{t('billsx.pushNote')}</p>
      </div>
      {deleting && (
        <ConfirmDialog
          message={t('billsx.deleteConfirm', { name: deleting.name })}
          confirmLabel={t('common.delete')}
          onConfirm={() => { remove(deleting); setForm(null) }}
          onCancel={() => setDeleting(null)}
        />
      )}
    </div>
  )
}
