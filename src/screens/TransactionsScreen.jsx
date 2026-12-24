import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowLeft, Search } from 'lucide-react'
import { Card, Input } from '../components/UI'
import { TxRow, EditLine } from '../components/SpendingCalendar'
import { useApp } from '../context/AppContext'
import { useDataVersion } from '../lib/useDataVersion'
import * as db from '../lib/db'
import { categoryLabel } from '../lib/categories'
import { fmtMoney } from '../lib/money'

const FILTERS = ['all', 'spend', 'income', 'unclear']
const PAGE = 60

// Every operation in one list, newest first, with a search: the bank app's
// "Activity" screen. Tap a line to say what it was, or move it to work.
export default function TransactionsScreen({ embedded = false }) {
  const { user, context, t, lang } = useApp()
  const version = useDataVersion()
  const navigate = useNavigate()
  const [rows, setRows] = useState(null)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('all')
  const [editing, setEditing] = useState(null)
  const [limit, setLimit] = useState(PAGE)

  useEffect(() => {
    if (!user) return
    db.listTransactions(user.id, context).then(setRows).catch(() => setRows([]))
  }, [user, context, version])

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    return (rows || [])
      .filter((x) => !x.is_payment && x.group !== 'transfer')
      .filter((x) => {
        if (filter === 'spend') return x.group !== 'income'
        if (filter === 'income') return x.group === 'income'
        if (filter === 'unclear') return x.needs_review
        return true
      })
      .filter((x) => !q || `${x.comment || ''} ${x.bank_name || ''} ${categoryLabel(x.group, x.category_key, lang)} ${x.amount}`.toLowerCase().includes(q))
  }, [rows, query, filter, lang])

  const total = shown.reduce((s, x) => s + (x.group === 'income' ? 0 : Number(x.amount || 0)), 0)
  const days = []
  for (const x of shown.slice(0, limit)) {
    const d = String(x.date).slice(0, 10)
    if (!days.length || days[days.length - 1].day !== d) days.push({ day: d, list: [] })
    days[days.length - 1].list.push(x)
  }

  return (
    <div className={embedded ? 'space-y-3' : 'flex flex-col min-h-[100svh] max-w-app mx-auto w-full px-5 py-4 space-y-3'}>
      {embedded
        ? <h2 className="text-sm font-semibold pt-1">{t('tx.title')}</h2>
        : (
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => navigate(-1)} className="p-1.5 text-muted" aria-label={t('common.back')}><ArrowLeft size={19} /></button>
            <h1 className="text-lg font-semibold">{t('tx.title')}</h1>
          </div>
        )}
      <div className="relative">
        <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted pointer-events-none" />
        <Input value={query} onChange={(e) => { setQuery(e.target.value); setLimit(PAGE) }} placeholder={t('tx.search')} aria-label={t('tx.search')} className="!pl-9" />
      </div>
      <div className="flex gap-1.5 flex-wrap">
        {FILTERS.map((f) => (
          <button key={f} type="button" onClick={() => { setFilter(f); setLimit(PAGE) }}
            className={`text-xs px-3 py-1.5 rounded-full border ${filter === f ? 'border-primary bg-primary/15 text-text' : 'border-white/10 text-muted'}`}>
            {t(`tx.f_${f}`)}
          </button>
        ))}
      </div>
      {rows === null && <p className="text-sm text-muted">{t('common.loading')}</p>}
      {rows !== null && !shown.length && <p className="text-sm text-muted py-6 text-center">{t('tx.none')}</p>}
      {query.trim() && shown.length > 0 && filter !== 'income' && (
        <p className="text-xs text-muted">{t('tx.found', { n: shown.length, amt: fmtMoney(total) })}</p>
      )}
      {days.map(({ day, list }) => (
        <Card key={day} className="!p-3 space-y-1">
          <p className="text-xs text-muted capitalize">{new Date(`${day}T12:00:00`).toLocaleDateString(lang, { weekday: 'short', day: 'numeric', month: 'long' })}</p>
          {list.map((x) => (editing === x.id
            ? <EditLine key={x.id} tx={x} lang={lang} t={t} userId={user.id} onDone={() => setEditing(null)} />
            : <TxRow key={x.id} tx={x} lang={lang} t={t} onClick={() => setEditing(x.id)} />))}
        </Card>
      ))}
      {shown.length > limit && (
        <button type="button" className="text-sm text-primary py-3" onClick={() => setLimit(limit + PAGE)}>{t('tx.more')}</button>
      )}
    </div>
  )
}
