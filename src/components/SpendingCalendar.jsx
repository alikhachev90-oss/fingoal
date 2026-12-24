import { useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, Pencil, Check } from 'lucide-react'
import { Card, Button, Input } from './UI'
import { useApp } from '../context/AppContext'
import * as db from '../lib/db'
import { suggestCategories, categoryLabel, pickLang, flatCategories } from '../lib/categories'
import { descriptorKey } from '../lib/bankDescriptor'
import { fmtMoney } from '../lib/money'
import { todayLocal } from '../lib/bills'

const GROUP_NAMES = {
  needs: { ru: 'Обязательное', en: 'Needs', es: 'Necesidades', fr: 'Essentiel' },
  wants: { ru: 'Хотелки', en: 'Wants', es: 'Deseos', fr: 'Envies' },
  savings: { ru: 'Сбережения', en: 'Savings', es: 'Ahorros', fr: 'Épargne' },
  income: { ru: 'Доход', en: 'Income', es: 'Ingresos', fr: 'Revenus' },
}
const DOT = { needs: 'bg-needs', wants: 'bg-wants', savings: 'bg-savings', income: 'bg-income' }

const pad = (n) => String(n).padStart(2, '0')
// Spending is what left for needs and wants; money set aside, income and
// moves between your own accounts are shown in the day's list, not the total.
const isSpend = (t) => (t.group === 'needs' || t.group === 'wants') && !t.is_payment && t.group !== 'transfer'

function shortMoney(n) {
  if (n >= 1000) return `${Math.round(n / 100) / 10}k`
  return String(Math.round(n))
}

// A month at a glance, like a bank app's spending calendar: each day shows
// what went out, darker the more it was; tap a day for its list, tap a line
// to say what it really was.
export default function SpendingCalendar({ transactions }) {
  const { user, t, lang } = useApp()
  const today = todayLocal()
  const [month, setMonth] = useState(today.slice(0, 7))
  const [selected, setSelected] = useState(today)
  const [editing, setEditing] = useState(null)

  const byDay = useMemo(() => {
    const map = {}
    for (const tx of transactions || []) {
      const d = String(tx.date).slice(0, 10)
      if (!d.startsWith(month)) continue
      ;(map[d] ||= { spend: 0, income: 0, list: [] }).list.push(tx)
      if (isSpend(tx)) map[d].spend += Number(tx.amount || 0)
      else if (tx.group === 'income') map[d].income += Number(tx.amount || 0)
    }
    return map
  }, [transactions, month])

  const [y, m] = month.split('-').map(Number)
  const daysInMonth = new Date(y, m, 0).getDate()
  // Weeks start on Monday for ru/es/fr, Sunday for en.
  const mondayFirst = lang !== 'en'
  const firstWeekday = new Date(y, m - 1, 1).getDay()
  const lead = mondayFirst ? (firstWeekday + 6) % 7 : firstWeekday
  const maxSpend = Math.max(1, ...Object.values(byDay).map((d) => d.spend))
  const monthSpend = Object.values(byDay).reduce((s, d) => s + d.spend, 0)
  const weekdayNames = Array.from({ length: 7 }, (_, i) => new Date(2024, 0, (mondayFirst ? 1 : 7) + i).toLocaleDateString(lang, { weekday: 'narrow' }))

  function shift(delta) {
    const d = new Date(y, m - 1 + delta, 1)
    const next = `${d.getFullYear()}-${pad(d.getMonth() + 1)}`
    if (next > today.slice(0, 7)) return
    setMonth(next)
    setSelected(next === today.slice(0, 7) ? today : `${next}-01`)
    setEditing(null)
  }

  const day = byDay[selected]
  const dayList = (day?.list || []).slice().sort((a, b) => Number(b.amount) - Number(a.amount))

  return (
    <Card className="!p-4 space-y-3">
      <div className="flex items-center justify-between">
        <button type="button" onClick={() => shift(-1)} className="text-muted p-1.5" aria-label="prev"><ChevronLeft size={17} /></button>
        <div className="text-center">
          <p className="text-sm font-semibold capitalize">{new Date(y, m - 1, 1).toLocaleDateString(lang, { month: 'long', year: 'numeric' })}</p>
          <p className="text-[11px] text-muted">{t('cal.monthSpend', { amt: fmtMoney(monthSpend) })}</p>
        </div>
        <button type="button" onClick={() => shift(1)} disabled={month >= today.slice(0, 7)} className="text-muted p-1.5 disabled:opacity-30" aria-label="next"><ChevronRight size={17} /></button>
      </div>

      <div className="grid grid-cols-7 gap-1 text-center" data-no-swipe>
        {weekdayNames.map((w, i) => <span key={i} className="text-[10px] text-muted uppercase">{w}</span>)}
        {Array.from({ length: lead }, (_, i) => <span key={`e${i}`} />)}
        {Array.from({ length: daysInMonth }, (_, i) => {
          const d = `${month}-${pad(i + 1)}`
          const info = byDay[d]
          const future = d > today
          const intensity = info?.spend ? 0.12 + 0.5 * (info.spend / maxSpend) : 0
          const isSel = d === selected
          return (
            <button
              key={d}
              type="button"
              disabled={future}
              onClick={() => { setSelected(d); setEditing(null) }}
              className={`relative rounded-lg aspect-square flex flex-col items-center justify-center transition-colors ${isSel ? 'ring-1 ring-primary' : ''} ${future ? 'opacity-25' : ''}`}
              style={{ background: intensity ? `rgb(var(--color-wants) / ${intensity})` : 'rgb(255 255 255 / 0.03)' }}
            >
              <span className={`text-[11px] leading-none ${d === today ? 'font-bold text-primary' : ''}`}>{i + 1}</span>
              {info?.spend > 0 && <span className="text-[9px] leading-none mt-0.5 font-num opacity-90">{shortMoney(info.spend)}</span>}
              {info?.income > 0 && <span className="absolute top-0.5 right-0.5 w-1.5 h-1.5 rounded-full bg-income" />}
            </button>
          )
        })}
      </div>

      <div className="pt-1 border-t border-white/5 space-y-1.5">
        <div className="flex items-baseline justify-between pt-2">
          <p className="text-sm font-semibold">{new Date(`${selected}T12:00:00`).toLocaleDateString(lang, { weekday: 'short', day: 'numeric', month: 'long' })}</p>
          <p className="text-xs text-muted">{t('cal.daySpend', { amt: fmtMoney(day?.spend || 0) })}</p>
        </div>
        {!dayList.length && <p className="text-xs text-muted py-2">{t('cal.empty')}</p>}
        {dayList.map((tx) => (
          editing === tx.id
            ? <EditLine key={tx.id} tx={tx} lang={lang} t={t} userId={user.id} onDone={() => setEditing(null)} />
            : <TxRow key={tx.id} tx={tx} lang={lang} t={t} onClick={() => setEditing(tx.id)} />
        ))}
      </div>
    </Card>
  )
}

// One operation in a list. A refund comes in as negative spending: it gives
// back part of a purchase, so it shows as money in, in the purchase's category.
export function TxRow({ tx, lang, t, onClick, showDate = false }) {
  const amt = Number(tx.amount || 0)
  const plus = tx.group === 'income' || amt < 0
  return (
    <button type="button" onClick={onClick} className="w-full flex items-center gap-2.5 py-1.5 text-left">
      <span className={`w-2 h-2 rounded-full shrink-0 ${DOT[tx.group] || 'bg-muted'}`} />
      <span className="min-w-0 flex-1">
        <span className="block text-sm truncate">{tx.comment || categoryLabel(tx.group, tx.category_key, lang)}</span>
        <span className="block text-[11px] text-muted truncate">
          {showDate ? `${new Date(`${String(tx.date).slice(0, 10)}T12:00:00`).toLocaleDateString(lang, { day: 'numeric', month: 'short' })} · ` : ''}
          {categoryLabel(tx.group, tx.category_key, lang)}{amt < 0 && tx.group !== 'income' ? ` · ${t('tx.refund')}` : ''}{tx.needs_review ? ` · ${t('cal.unclear')}` : ''}
        </span>
      </span>
      <span className={`text-sm font-num shrink-0 ${plus ? 'text-income' : ''}`}>{plus ? '+' : '−'}{fmtMoney(Math.abs(amt), { decimals: true })}</span>
      <Pencil size={12} className="text-muted shrink-0" />
    </button>
  )
}

// Fix one line in place: new words, category from those words or a tap.
export function EditLine({ tx, lang, t, userId, onDone }) {
  const [text, setText] = useState(tx.comment || '')
  const [picked, setPicked] = useState({ group: tx.group, key: tx.category_key, sub: tx.sub || null })
  const [remember, setRemember] = useState(false)
  const [work, setWork] = useState(tx.context === 'business')
  const [showAll, setShowAll] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const isIncome = tx.group === 'income'

  const options = useMemo(() => {
    const found = suggestCategories(text, lang, 5).filter((s) => (isIncome ? s.group === 'income' : s.group !== 'income'))
    const current = { group: tx.group, key: tx.category_key, sub: tx.sub || null, label: categoryLabel(tx.group, tx.category_key, lang) }
    const every = showAll
      ? flatCategories(lang).filter((c) => (isIncome ? c.group === 'income' : c.group !== 'income')).map((c) => ({ group: c.group, key: c.key, sub: null, label: c.label }))
      : []
    const all = [current, ...found, ...every]
    const seen = new Set()
    return all.filter((o) => { const k = `${o.group}:${o.key}:${o.sub || ''}`; if (seen.has(k)) return false; seen.add(k); return true })
  }, [text, lang, tx, isIncome, showAll])

  async function save() {
    setSaving(true)
    setError('')
    try {
      const context = work ? 'business' : 'personal'
      const patch = { comment: text.trim() || tx.comment, group: picked.group, category_key: picked.key, sub: picked.sub || null, needs_review: false, context }
      const placeKey = remember ? descriptorKey(tx.bank_name || '') : ''
      let ids = [tx.id]
      if (placeKey) {
        // The same place everywhere: earlier payments there move too.
        const all = await db.listTransactions(userId, tx.context || 'personal').catch(() => [])
        ids = [...new Set([tx.id, ...all.filter((x) => x.bank_name && descriptorKey(x.bank_name) === placeKey && (x.group === 'income') === isIncome).map((x) => x.id)])]
      }
      // Category and work/personal go to every payment at the place; the words
      // typed describe this one.
      const shared = isIncome ? { needs_review: false, context } : { group: patch.group, category_key: patch.category_key, sub: patch.sub, needs_review: false, context }
      await db.updateTransactions(userId, ids, shared)
      await db.updateTransactions(userId, [tx.id], { comment: patch.comment })
      if (placeKey) await db.saveMerchantRule(userId, placeKey, { comment: patch.comment, group: patch.group, category_key: patch.category_key, sub: patch.sub, context }).catch(() => {})
      onDone()
    } catch (e) {
      setError(e.message)
      setSaving(false)
    }
  }

  return (
    <div className="bg-surface2 rounded-xl p-3 space-y-2.5">
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-[11px] text-muted font-mono truncate">{tx.bank_name || tx.comment}</p>
        <p className="text-sm font-num shrink-0">{fmtMoney(tx.amount, { decimals: true })}</p>
      </div>
      <Input value={text} onChange={(e) => setText(e.target.value)} placeholder={t('review.placeholder')} aria-label={t('review.placeholder')} maxLength={80} />
      <div className="flex flex-wrap gap-1.5">
        {options.map((o) => {
          const on = o.group === picked.group && o.key === picked.key && (o.sub || null) === (picked.sub || null)
          return (
            <button key={`${o.group}:${o.key}:${o.sub || ''}`} type="button" onClick={() => setPicked(o)}
              className={`text-xs px-2.5 py-1.5 rounded-full border ${on ? 'border-primary bg-primary/15 text-text' : 'border-white/10 text-muted'}`}>
              {pickLang(GROUP_NAMES[o.group], lang)} → {o.label}
            </button>
          )
        })}
      </div>
      {!showAll && <button type="button" className="text-xs text-primary" onClick={() => setShowAll(true)}>{t('cal.allCategories')}</button>}
      <label className="flex items-center gap-2 text-xs text-muted">
        <input type="checkbox" checked={work} onChange={(e) => setWork(e.target.checked)} />
        {isIncome ? t('tx.workIncome') : t('tx.workSpend')}
      </label>
      {tx.bank_name && (
        <label className="flex items-center gap-2 text-xs text-muted">
          <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
          {t('cal.remember')}
        </label>
      )}
      {error && <p className="text-xs text-wants">{error}</p>}
      <div className="flex gap-2">
        <Button type="button" variant="secondary" onClick={onDone}>{t('common.cancel')}</Button>
        <Button type="button" icon={Check} disabled={saving} onClick={save}>{saving ? t('common.saving') : t('common.save')}</Button>
      </div>
    </div>
  )
}
