import './DashboardScreen.css'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Wallet, ArrowRight, Settings, HelpCircle, ClipboardList, Plus } from 'lucide-react'
import { Card, Button, IconCircle, EmptyState } from '../components/UI'
import Fold from '../components/Fold'
import FormulaCard from '../components/FormulaCard'
import { TxRow, EditLine } from '../components/SpendingCalendar'
import { useApp } from '../context/AppContext'
import * as db from '../lib/db'
import { carryoverFromPreviousMonths } from '../lib/finance'
import { computeAccountBalance, nextDateForDay, daysUntil } from '../lib/creditCards'
import { getDebtKind, debtKindLabel } from '../lib/debtKinds'
import { getReminders, upcomingBillsThisMonth } from '../lib/reminders'
import { billStatus, todayLocal } from '../lib/bills'
import { refreshCardReminders } from '../lib/cardReminders'
import { syncServerReminders } from '../lib/serverReminders'
import { useDataVersion } from '../lib/useDataVersion'
import { fmtMoney } from '../lib/money'

const fmt = (n) => fmtMoney(n)

// Self-employed: roughly a quarter of work income goes to federal + CA tax and
// self-employment tax. Kept aside, not counted as free money.
const TAX_SHARE = 0.25
function lastTaxDate(today = new Date()) {
  const y = today.getFullYear()
  const md = `${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`
  const marks = ['01-15', '04-15', '06-15', '09-15'].filter((m) => m <= md)
  return marks.length ? `${y}-${marks[marks.length - 1]}` : `${y - 1}-09-15`
}

// Home: only what someone opening the app wants to know right now — how much
// is free, what has to be paid soon, what went out lately. Everything else
// lives in its own tab or under "More".
export default function DashboardScreen() {
  const { user, context, t, lang } = useApp()
  const dataVersion = useDataVersion()
  const [settings, setSettings] = useState(undefined)
  const [transactions, setTransactions] = useState([])
  const [accounts, setAccounts] = useState([])
  const [debts, setDebts] = useState([])
  const [recurring, setRecurring] = useState([])
  const [bizIncome, setBizIncome] = useState(0)
  const [editing, setEditing] = useState(null)

  useEffect(() => {
    if (!user) return
    db.getSettings(user.id, context).then(setSettings).catch(() => setSettings(null))
    db.listTransactions(user.id, context).then(setTransactions).catch(() => setTransactions([]))
    db.listAccounts(user.id, context).then(setAccounts).catch(() => setAccounts([]))
    db.listDebts(user.id, context).then(setDebts).catch(() => setDebts([]))
    db.listBills(user.id, context).then(setRecurring).catch(() => setRecurring([]))
    // Work income since the last estimated-tax date: part of it is the IRS's.
    db.listTransactions(user.id, 'business').then((txs) => {
      const since = lastTaxDate()
      setBizIncome(txs.filter((x) => x.group === 'income' && String(x.date) >= since).reduce((sum, x) => sum + Number(x.amount || 0), 0))
    }).catch(() => setBizIncome(0))
  }, [user, context, dataVersion])

  // Keep the daily "pay the card off" reminders in step with real balances.
  useEffect(() => {
    if (user && accounts?.length && refreshCardReminders(user.id, accounts, transactions)) syncServerReminders(user)
  }, [user, accounts, transactions])

  if (settings === undefined) {
    return <div className="min-h-[100svh] flex items-center justify-center text-muted">{t('common.loading')}</div>
  }
  if (!settings) {
    return (
      <div className="flex flex-col min-h-[100svh] max-w-app mx-auto w-full items-center justify-center px-6">
        <EmptyState
          icon={ClipboardList}
          title={t('dashboard.onboardingRequired')}
          subtitle={`${t('dashboard.needsBudget')}: ${context === 'personal' ? t('topbar.personal') : t('topbar.business')}`}
          action={<Link to="/onboarding"><Button icon={ArrowRight} className="!w-auto px-5">{t('common.next')}</Button></Link>}
        />
      </div>
    )
  }

  const today = todayLocal()
  const daysInMonth = new Date(Number(today.slice(0, 4)), Number(today.slice(5, 7)), 0).getDate()
  const daysRemaining = daysInMonth - Number(today.slice(8, 10)) + 1

  // ---- what has to be paid: monthly bills with dates, card due days, loans
  const recurringRows = recurring.map((b) => ({ bill: b, ...billStatus(b, today) }))
  const dated = [
    ...recurringRows.map((r) => ({ id: `rb:${r.bill.id}`, name: r.bill.name, amount: Number(r.bill.amount || 0), daysLeft: r.daysLeft, paid: r.paid })),
    ...accounts.filter((a) => a.type === 'credit' && a.due_day).map((a) => {
      const owed = Math.max(0, computeAccountBalance(a, transactions))
      return { id: `card:${a.id}`, name: a.name, amount: owed, daysLeft: daysUntil(nextDateForDay(a.due_day)), paid: owed <= 0 }
    }),
  ].filter((x) => !x.paid).sort((a, b) => a.daysLeft - b.daysLeft)
  const undated = debts.filter((d) => Number(d.min_payment) > 0 && Number(d.balance) > 0).map((d) => {
    const kind = getDebtKind(user, d.id)
    return { id: `debt:${d.id}`, name: kind ? `${debtKindLabel(kind, lang)}: ${d.name}` : d.name, amount: Number(d.min_payment) }
  })
  const recurringAhead = recurringRows
    .filter((r) => !r.paid && r.daysLeft >= 0 && r.due.slice(0, 7) === today.slice(0, 7))
    .reduce((sum, r) => sum + Number(r.bill.amount || 0), 0)
  const billsAhead = upcomingBillsThisMonth(getReminders(user.id, context)) + recurringAhead

  // ---- the one number
  const linked = accounts.filter((a) => a.bank_balance != null)
  const hasBank = linked.some((a) => a.type !== 'credit')
  const cashAccounts = accounts.filter((a) => a.type === 'cash').reduce((sum, a) => sum + Math.max(0, computeAccountBalance(a, transactions)), 0)
  const cashNow = linked.filter((a) => a.type !== 'credit').reduce((sum, a) => sum + Number(a.bank_balance || 0), 0) + cashAccounts
  const cardsOwed = linked.filter((a) => a.type === 'credit').reduce((sum, a) => sum + Math.max(0, Number(a.bank_balance || 0)), 0)
  const taxReserve = Math.round(bizIncome * TAX_SHARE)
  const balanceAt = linked.map((a) => a.balance_at).filter(Boolean).sort().pop()
  // Without a linked bank: what's left from income minus spending, this month
  // and before — the same arithmetic the history shows.
  const monthKey = today.slice(0, 7)
  const monthTx = transactions.filter((x) => String(x.date).startsWith(monthKey) && !x.is_payment && x.group !== 'transfer')
  const netMonth = monthTx.reduce((sum, x) => sum + (x.group === 'income' ? 1 : -1) * Number(x.amount || 0), 0)
  const base = hasBank ? cashNow : carryoverFromPreviousMonths(transactions) + netMonth
  const freeNow = base - cardsOwed - billsAhead - taxReserve
  const freePerDay = freeNow / daysRemaining

  const reviewCount = transactions.filter((x) => x.needs_review).length
  const recent = transactions.filter((x) => !x.is_payment && x.group !== 'transfer' && x.group !== 'savings').slice(0, 5)
  const name = user?.user_metadata?.full_name || user?.user_metadata?.name || user?.email?.split('@')[0] || ''
  const when = (n) => (n < 0 ? t('billsx.overdue', { n: -n }) : n === 0 ? t('billsx.today') : n === 1 ? t('billsx.tomorrow') : t('billsx.inDays', { n }))
  const upcomingTotal = dated.filter((x) => x.daysLeft <= 31).reduce((s, x) => s + x.amount, 0) + undated.reduce((s, x) => s + x.amount, 0)

  return (
    <div className="home-reference flex flex-col min-h-[100svh] max-w-app mx-auto w-full">
      <header className="flex items-center justify-between px-5 pt-5 pb-1">
        <div className="min-w-0">
          <p className="text-xs text-muted">{t('home.welcome')}</p>
          <h1 className="text-xl font-semibold truncate">{name}</h1>
        </div>
        <Link to="/settings" aria-label={t('topbar.settings')} className="home-tool"><Settings size={16} /></Link>
      </header>

      <div className="dashboard-content flex-1 px-5 py-3 space-y-3">
        {reviewCount > 0 && (
          <Link to="/review" className="glass rounded-[18px] px-4 py-3 flex items-center gap-2.5 text-sm font-medium">
            <HelpCircle size={18} className="text-wants shrink-0" />
            <span className="flex-1">{t('review.banner', { n: reviewCount })}</span>
            <ArrowRight size={16} className="text-muted" />
          </Link>
        )}

        <Card className="balance-hero !p-5">
          <div className="flex items-center gap-3">
            <IconCircle icon={Wallet} className="bg-primary/10 text-primary !rounded-full" size={34} iconSize={16} />
            <p className="text-sm text-white/80 flex-1">{t('free.title')}</p>
          </div>
          <p className={`metric-hero font-num mt-3 ${freeNow < 0 ? 'text-wants' : 'text-text'}`}>{fmt(freeNow)}</p>
          {freeNow >= 0
            ? <p className="text-sm mt-1">{t('free.perDay', { amt: fmt(freePerDay), n: daysRemaining })}</p>
            : <p className="text-xs text-wants mt-1 leading-relaxed">{t('free.neg')}</p>}
          <p className="text-xs text-muted mt-3 leading-relaxed">
            {hasBank ? t('free.breakdown', { cash: fmt(cashNow) }) : t('free.breakdownManual', { cash: fmt(base) })}
            {cardsOwed > 0 ? ` − ${t('free.minusCards', { amt: fmt(cardsOwed) })}` : ''}
            {billsAhead > 0 ? ` − ${t('free.minusBills', { amt: fmt(billsAhead) })}` : ''}
            {taxReserve > 0 ? ` − ${t('free.minusTax', { amt: fmt(taxReserve) })}` : ''}
            {balanceAt ? ` · ${t('free.asOf', { time: new Date(balanceAt).toLocaleString(lang, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) })}` : ''}
          </p>
        </Card>

        <FormulaCard transactions={transactions} settings={settings} debts={debts} />

        <Fold id="home_upcoming" title={t('home.upcoming')} right={upcomingTotal > 0 ? fmt(upcomingTotal) : ''}>
          {!dated.length && !undated.length ? (
            <Link to="/bills" className="flex items-center gap-2 text-sm text-primary py-1"><Plus size={15} />{t('home.addBills')}</Link>
          ) : (
            <div className="space-y-1.5">
              {dated.slice(0, 4).map((x) => (
                <div key={x.id} className="flex items-center gap-2 text-sm">
                  <span className="flex-1 min-w-0 truncate">{x.name}</span>
                  <span className={`text-xs shrink-0 ${x.daysLeft < 0 ? 'text-wants font-medium' : x.daysLeft <= 3 ? 'text-primary font-medium' : 'text-muted'}`}>{when(x.daysLeft)}</span>
                  <span className="font-num shrink-0 w-20 text-right">{fmt(x.amount)}</span>
                </div>
              ))}
              {undated.map((x) => (
                <div key={x.id} className="flex items-center gap-2 text-sm">
                  <span className="flex-1 min-w-0 truncate">{x.name}</span>
                  <span className="text-xs text-muted shrink-0">{t('home.monthly')}</span>
                  <span className="font-num shrink-0 w-20 text-right">{fmt(x.amount)}</span>
                </div>
              ))}
              <Link to="/bills" className="flex items-center gap-1 text-xs text-primary pt-1.5">{t('home.allBills')} <ArrowRight size={13} /></Link>
            </div>
          )}
        </Fold>

        <Fold id="home_recent" title={t('home.recent')}>
          {!recent.length && <p className="text-sm text-muted">{t('cal.empty')}</p>}
          <div className="space-y-0.5">
            {recent.map((x) => (editing === x.id
              ? <EditLine key={x.id} tx={x} lang={lang} t={t} userId={user.id} onDone={() => setEditing(null)} />
              : <TxRow key={x.id} tx={x} lang={lang} t={t} showDate onClick={() => setEditing(x.id)} />))}
          </div>
          <Link to="/history" className="flex items-center gap-1 text-xs text-primary pt-2">{t('tx.all')} <ArrowRight size={13} /></Link>
        </Fold>
      </div>
    </div>
  )
}
