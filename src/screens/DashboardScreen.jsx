import './DashboardScreen.css'
import FeedbackButton from '../components/FeedbackButton'
import EssentialPaymentsEditor from '../components/EssentialPaymentsEditor'
import { billLabel } from '../lib/essentialBudget'
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer } from 'recharts'
import { Flame, Wallet, ShieldCheck, TrendingDown, PiggyBank, ArrowRight, Target, Compass, ClipboardList, Settings, Landmark, CreditCard, ChevronLeft, ChevronRight, Sparkles, HelpCircle, CalendarClock, HandCoins } from 'lucide-react'
import DailyQuoteCard from '../components/DailyQuoteCard'
import PathCard from '../components/PathCard'
import { CoachLink } from './CoachScreen'
import { GoalVisionBanner } from '../components/GoalVision'
import LearnCard, { WelcomeModal, useWelcome } from '../components/LearnCard'
import { refreshCardReminders } from '../lib/cardReminders'
import { syncServerReminders } from '../lib/serverReminders'
import BatteryProgress from '../components/BatteryProgress'
import SpendingCalendar from '../components/SpendingCalendar'
import InfoTag from '../components/InfoTag'
import ReminderButton from '../components/ReminderButton'
import HabitTipModal from '../components/HabitTipModal'
import TourGuide from '../components/TourGuide'
import { Card, Button, StatTile, IconCircle, EmptyState, ProgressBar } from '../components/UI'
import { useApp } from '../context/AppContext'
import * as db from '../lib/db'
import { findCategory, pickLang, subLabel, subHint } from '../lib/categories'
import AccountPicker from '../components/AccountPicker'
import { getPayFrom, setPayFrom } from '../lib/payFrom'
import { carryoverFromPreviousMonths, computeGoalPlan, computeSafeToSpendToday, deriveMonthlyIncome } from '../lib/finance'
import { detectHabitTip, dismissHabitTip } from '../lib/habitTips'
import { TOURS } from '../lib/tours'
import { getDebtKind, debtKindLabel } from '../lib/debtKinds'
import { computeAccountBalance, nextDateForDay, daysUntil } from '../lib/creditCards'
import { getCoachAction } from '../lib/coach'
import { toDate, todayStr } from '../lib/dates'
import { computePath, saveRate } from '../lib/path'
import { computeWaterfall } from '../lib/waterfall'
import { getReminders, upcomingBillsThisMonth } from '../lib/reminders'
import { billStatus, todayLocal } from '../lib/bills'
import { daysWord } from '../i18n/strings'
import { useDataVersion } from '../lib/useDataVersion'
import { fmtMoney } from '../lib/money'

function fmt(n) {
  return fmtMoney(n)
}

// Rank-based heat color (largest slice = red, smallest = green) instead of a
// palette tied to needs/wants/savings — this is what the requested chart
// style actually needs: color encodes "how big a share", not which group.
function rankColor(idx, total) {
  if (total <= 1) return 'hsl(5, 50%, 61%)'
  const hue = Math.round(5 + (idx / (total - 1)) * 125)
  return `hsl(${hue}, 50%, 61%)`
}

const MONTH_FMT = { en: 'en-US', es: 'es-ES', fr: 'fr-FR', ru: 'ru-RU' }

// Self-employed: roughly a quarter of work income goes to federal + CA tax and
// self-employment tax. Kept aside, not counted as free money.
const TAX_SHARE = 0.25
function lastTaxDate(today = new Date()) {
  const y = today.getFullYear()
  const md = `${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`
  const marks = ['01-15', '04-15', '06-15', '09-15'].filter((m) => m <= md)
  return marks.length ? `${y}-${marks[marks.length - 1]}` : `${y - 1}-09-15`
}

export default function DashboardScreen() {
  const { user, context, t, lang } = useApp()
  // Reload when something is logged on another tab (they stay mounted).
  const dataVersion = useDataVersion()
  const [settings, setSettings] = useState(undefined)
  const [editingBills, setEditingBills] = useState(false)
  const [transactions, setTransactions] = useState([])
  const [goals, setGoals] = useState([])
  const [debts, setDebts] = useState([])
  const [accounts, setAccounts] = useState([])
  const [bizIncome, setBizIncome] = useState(0)
  const [recurring, setRecurring] = useState([])
  const [ious, setIous] = useState([])
  const [streak, setStreak] = useState(0)
  const [last7, setLast7] = useState(0)
  const [checkedInToday, setCheckedInToday] = useState(false)
  const [checkinSkipped, setCheckinSkipped] = useState(false)
  const [checkinAsking, setCheckinAsking] = useState(false)
  const [checkinAmount, setCheckinAmount] = useState('')
  // null = the default (last used, else the first cash/debit account).
  const [checkinFrom, setCheckinFrom] = useState(null)
  const [checkinBusy, setCheckinBusy] = useState(false)
  const [habitTip, setHabitTip] = useState(null)
  const [tourActive, setTourActive] = useState(false)
  // First visit: the welcome offer comes before the walkthrough.
  const welcome = useWelcome(user?.id)
  const [tourLater, setTourLater] = useState(false)
  const [monthOffset, setMonthOffset] = useState(0)
  const [chartTab, setChartTab] = useState('expenses') // 'income' | 'expenses'

  useEffect(() => {
    if (!user) return
    // Without these catches a network/permission hiccup leaves settings as
    // undefined forever, i.e. the screen is stuck on "Загрузка…" with no clue why.
    db.getSettings(user.id, context).then(setSettings).catch(() => setSettings(null))
    db.listTransactions(user.id, context).then((txs) => {
      setTransactions(txs)
      setHabitTip(detectHabitTip(user.id, context, txs))
    }).catch(() => setTransactions([]))
    db.listGoals(user.id, context).then(setGoals).catch(() => setGoals([]))
    db.listDebts(user.id, context).then(setDebts).catch(() => setDebts([]))
    db.listAccounts(user.id, context).then(setAccounts).catch(() => setAccounts([]))
    // Work income since the last estimated-tax date (Jan 15, Apr 15, Jun 15,
    // Sep 15): a share of it belongs to the IRS, not to spending.
    db.listTransactions(user.id, 'business').then((txs) => {
      const since = lastTaxDate()
      setBizIncome(txs.filter((x) => x.group === 'income' && String(x.date) >= since).reduce((sum, x) => sum + Number(x.amount || 0), 0))
    }).catch(() => setBizIncome(0))
    db.listBills(user.id, context).then(setRecurring).catch(() => setRecurring([]))
    db.listIous(user.id, context).then(setIous).catch(() => setIous([]))
    refreshCheckins()
  }, [user, context, dataVersion])

  function closeHabitTip() {
    if (habitTip) dismissHabitTip(user.id, context, habitTip.key)
    setHabitTip(null)
  }

  function refreshCheckins() {
    db.getCheckins(user.id, context).then((c) => {
      setStreak(db.computeStreak(c))
      setLast7(db.checkinsLast7(c))
      const today = todayStr()
      setCheckedInToday(c.some((x) => x.date === today))
    })
  }

  // "Yes, I did" used to just tick the streak without ever asking how much —
  // so the number the person actually saved never reached the goal. Now it
  // asks, files the amount as a savings transaction, and moves the goal.
  async function handleCheckIn() {
    if (!checkinAmount) {
      setCheckinAsking(true)
      return
    }
    const amount = parseFloat(String(checkinAmount).replace(',', '.'))
    if (!Number.isFinite(amount) || amount <= 0) return
    setCheckinBusy(true)
    const fromId = checkinFrom ?? getPayFrom(user.id, context, accounts || [])
    try {
      await db.addTransaction(user.id, context, {
        amount,
        date: todayStr(),
        comment: t('dashboard.checkinComment'),
        group: 'savings',
        // With a goal it's money for that goal; without one, the cushion.
        category_key: topGoal ? 'goal' : 'emergency',
        sub: null,
        account_id: fromId || null,
      })
      if (fromId) setPayFrom(user.id, context, fromId)
      if (topGoal) await db.addToGoalSavings(user.id, topGoal.id, amount)
      await db.checkInToday(user.id, context)
      const txs = await db.listTransactions(user.id, context).catch(() => null)
      if (txs) setTransactions(txs)
      const gs = await db.listGoals(user.id, context).catch(() => null)
      if (gs) setGoals(gs)
      setCheckinAsking(false)
      setCheckinAmount('')
      refreshCheckins()
    } finally {
      setCheckinBusy(false)
    }
  }

  // Marks the day without recording an amount — for someone who put money
  // aside outside the app and just wants the streak to stay honest.
  async function handleCheckInNoAmount() {
    await db.checkInToday(user.id, context)
    setCheckinAsking(false)
    setCheckinAmount('')
    refreshCheckins()
  }

  const monthTx = useMemo(() => {
    const now = new Date()
    return transactions.filter((t) => {
      const d = toDate(t.date)
      return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear()
    })
  }, [transactions])

  const byGroup = useMemo(() => {
    const totals = { needs: 0, wants: 0, savings: 0 }
    for (const t of monthTx) {
      // A credit-card payment moves money to the card; the purchases it covers
      // were already counted as spending, so counting it again double-charges
      // the month. Same for transfers between the person's own accounts.
      if (t.is_payment || t.group === 'transfer') continue
      totals[t.group] = (totals[t.group] || 0) + t.amount
    }
    return totals
  }, [monthTx])

  const [drilldown, setDrilldown] = useState(null) // {group,key,name,total}

  // The month-navigable chart is deliberately separate from `monthTx` above —
  // safe-to-spend/streak/bills stay pinned to the real current month no
  // matter what month the chart card is browsing.
  const chartMonthDate = useMemo(() => {
    const d = new Date()
    d.setDate(1)
    d.setMonth(d.getMonth() + monthOffset)
    return d
  }, [monthOffset])

  const chartMonthTx = useMemo(() => {
    return transactions.filter((t) => {
      const d = toDate(t.date)
      return d.getMonth() === chartMonthDate.getMonth() && d.getFullYear() === chartMonthDate.getFullYear()
    })
  }, [transactions, chartMonthDate])

  const drilldownSubs = useMemo(() => {
    if (!drilldown) return []
    const totals = {}
    for (const t of chartMonthTx) {
      if (t.group !== drilldown.group || t.category_key !== drilldown.key) continue
      const displayLabel = t.sub ? subLabel(drilldown.group, drilldown.key, t.sub, lang) : pickLang({ ru: 'Без подкатегории', en: 'Uncategorized', es: 'Sin subcategoría', fr: 'Sans sous-catégorie' }, lang)
      const id = t.sub || '__none__'
      totals[id] = totals[id] || { value: 0, name: displayLabel, hint: t.sub ? subHint(drilldown.group, drilldown.key, t.sub, lang) : null }
      totals[id].value += t.amount
    }
    return Object.values(totals).sort((a, b) => b.value - a.value)
  }, [drilldown, chartMonthTx, lang])

  // "Expenses" excludes money moved into savings/goals — that's not spending.
  const chartByCategory = useMemo(() => {
    const totals = {}
    for (const tx of chartMonthTx) {
      // Transfers move money between the person's own accounts and a card
      // payment repeats spending already counted — neither is a new expense.
      if (tx.group === 'savings' || tx.group === 'income' || tx.group === 'transfer' || tx.is_payment) continue
      const cat = findCategory(tx.group, tx.category_key)
      const label = pickLang(cat?.label, lang) || tx.category_key
      const id = `${tx.group}:${tx.category_key}`
      totals[id] = totals[id] || { value: 0, group: tx.group, key: tx.category_key, name: label }
      totals[id].value += tx.amount
    }
    return Object.values(totals).sort((a, b) => b.value - a.value)
  }, [chartMonthTx, lang])

  const chartExpenseTotal = chartByCategory.reduce((s, c) => s + c.value, 0)
  // The income tab must show the same month the chart is showing, and it must
  // be logged income — not a budget figure, which is what made two different
  // "income" numbers sit next to each other on this screen.
  const chartIncomeTotal = chartMonthTx
    .filter((tx) => tx.group === 'income')
    .reduce((s, tx) => s + Number(tx.amount || 0), 0)

  const rankedPieData = chartByCategory.map((c, idx) => ({
    ...c,
    color: rankColor(idx, chartByCategory.length),
    pct: chartExpenseTotal > 0 ? (c.value / chartExpenseTotal) * 100 : 0,
  }))

  // Same breakdown for the income tab: where the money actually came from.
  const chartIncomeByCategory = useMemo(() => {
    const totals = {}
    for (const tx of chartMonthTx) {
      if (tx.group !== 'income') continue
      const cat = findCategory(tx.group, tx.category_key)
      const label = pickLang(cat?.label, lang) || tx.category_key
      const id = `${tx.group}:${tx.category_key}`
      totals[id] = totals[id] || { value: 0, group: tx.group, key: tx.category_key, name: label }
      totals[id].value += Number(tx.amount || 0)
    }
    return Object.values(totals).sort((a, b) => b.value - a.value)
  }, [chartMonthTx, lang])

  // The rank ramp runs red (biggest) to green (smallest), which reads as a
  // warning — right for spending, wrong for income. Same palette, reversed, so
  // the biggest earner comes out green; a lone income source is green too,
  // where the shared helper would hand back its single-slice red.
  const rankedIncomeData = chartIncomeByCategory.map((c, idx) => ({
    ...c,
    color: chartIncomeByCategory.length <= 1
      ? 'hsl(118, 46%, 65%)'
      : rankColor(chartIncomeByCategory.length - 1 - idx, chartIncomeByCategory.length),
    pct: chartIncomeTotal > 0 ? (c.value / chartIncomeTotal) * 100 : 0,
  }))

  const activePieData = chartTab === 'income' ? rankedIncomeData : rankedPieData

  // Income comes from logged transactions, not from a figure typed at signup.
  const monthlyIncome = deriveMonthlyIncome(transactions)
  const monthlyNeedsBudget = Object.values(settings?.needs_budget || {}).reduce((s, v) => s + (v || 0), 0)
  const spentNeeds = byGroup.needs
  const freeMoney = monthlyIncome - monthlyNeedsBudget - byGroup.wants - byGroup.savings

  // Real money in/out this month, from actual logged transactions — not the
  // manually-configured budget figures above. "Остаток" is deliberately the
  // SAME number AccountsScreen computes per account (computeAccountBalance),
  // just summed across every non-credit account, so it never drifts from
  // what /accounts shows: one ground truth for "how much money do I have",
  // instead of a separately-derived estimate that can disagree with reality.
  const realIncomeThisMonth = monthTx.filter((tx) => tx.group === 'income').reduce((s, tx) => s + tx.amount, 0)
  const realExpenseThisMonth = byGroup.needs + byGroup.wants
  // The third figure sits in a row headed "this month" next to income and
  // expenses, so it has to be this month's arithmetic. It used to be the sum
  // of account balances, which stayed at $0 while income read $5,000 — money
  // logged without picking an account simply never reached it.
  const netThisMonth = realIncomeThisMonth - realExpenseThisMonth - byGroup.savings
  // Spending resets each month; what's left over from earlier months rolls in.
  const carryover = carryoverFromPreviousMonths(transactions)
  const moneyLeftTotal = carryover + netThisMonth
  const totalBalance = (accounts || [])
    .filter((a) => a.type !== 'credit')
    .reduce((s, a) => s + computeAccountBalance(a, transactions), 0)

  // Where the money actually sits, pile by pile — the same balances /accounts
  // shows, so a glance here answers "how much cash do I have on me".
  const moneyPiles = (() => {
    const piles = { cash: 0, debit: 0, credit: 0 }
    const has = { cash: false, debit: false, credit: false }
    for (const a of accounts || []) {
      const kind = a.type === 'cash' || a.type === 'credit' ? a.type : 'debit'
      const b = computeAccountBalance(a, transactions)
      piles[kind] += kind === 'credit' ? Math.max(0, b) : b
      has[kind] = true
    }
    return ['cash', 'debit', 'credit'].filter((k) => has[k]).map((k) => ({ kind: k, amount: piles[k] }))
  })()

  // The one number: what's really free until the month ends. Starts from what
  // the bank says is in the accounts, minus what's owed on linked cards, the
  // bills still due this month and the share of work income kept for taxes.
  const linked = (accounts || []).filter((a) => a.bank_balance != null)
  const hasBank = linked.some((a) => a.type !== 'credit')
  const cashNow = hasBank
    ? linked.filter((a) => a.type !== 'credit').reduce((sum, a) => sum + Number(a.bank_balance || 0), 0)
      + (accounts || []).filter((a) => a.type === 'cash').reduce((sum, a) => sum + Math.max(0, computeAccountBalance(a, transactions)), 0)
    : 0
  const cardsOwed = linked.filter((a) => a.type === 'credit').reduce((sum, a) => sum + Math.max(0, Number(a.bank_balance || 0)), 0)
  const taxReserve = Math.round(bizIncome * TAX_SHARE)
  const balanceAt = linked.map((a) => a.balance_at).filter(Boolean).sort().pop()

  // Keep the daily "pay the card off" reminders in step with real balances.
  useEffect(() => {
    if (user && accounts?.length && refreshCardReminders(user.id, accounts, transactions)) syncServerReminders(user)
  }, [user, accounts, transactions])

  const openDebtTotal = (debts || []).reduce((sum, d) => sum + Math.max(0, Number(d.balance) || 0), 0)

  const topGoal = goals[0]
  const topGoalPlan = topGoal && settings ? computeGoalPlan(
    { targetAmount: topGoal.target_amount, savedAmount: topGoal.saved_amount, deadline: topGoal.deadline },
    { monthlyIncome, monthlyNeeds: monthlyNeedsBudget },
  ) : null

  // The month's waterfall: income (plus what carried over) fills the base,
  // then pay-yourself-first, then the goal's monthly share; the rest is free.
  // Monthly payments still ahead this month (rent on the 28th) are money
  // that's already spoken for, so they come off what's free now.
  const todayYmd = todayLocal()
  const recurringRows = recurring.map((b) => ({ bill: b, ...billStatus(b, todayYmd) })).sort((a, b) => a.daysLeft - b.daysLeft)
  const recurringAhead = recurringRows
    .filter((r) => r.daysLeft >= 0 && r.due.slice(0, 7) === todayYmd.slice(0, 7))
    .reduce((sum, r) => sum + Number(r.bill.amount || 0), 0)
  const upcomingBills = upcomingBillsThisMonth(getReminders(user.id, context)) + recurringAhead
  const openIous = ious.filter((x) => !x.settled_at)
  const owedToMe = openIous.filter((x) => x.direction === 'owed').reduce((sum, x) => sum + Number(x.amount || 0), 0)
  const iOwe = openIous.filter((x) => x.direction === 'owe').reduce((sum, x) => sum + Number(x.amount || 0), 0)
  const essentialsNeed = Math.max(monthlyNeedsBudget, byGroup.needs + upcomingBills)
  const rateNow = saveRate(user)
  const goalMonthly = topGoalPlan && Number.isFinite(topGoalPlan.perMonth) ? Math.max(0, topGoalPlan.perMonth) : 0
  const waterfall = computeWaterfall({
    available: realIncomeThisMonth + Math.max(0, carryover),
    needs: essentialsNeed,
    pyfAmount: (realIncomeThisMonth * rateNow) / 100,
    goalPerMonth: goalMonthly,
  })
  const pathStepKey = computePath({ transactions, settings, debts, goals }).current?.key
  // The limit follows the same order: the goal's share is set aside too, as far
  // as the month's income stretches after the base and pay-yourself-first.
  const pyfMonthly = (monthlyIncome * rateNow) / 100
  const goalReserve = Math.min(goalMonthly, Math.max(0, monthlyIncome - essentialsNeed - pyfMonthly))

  // Today's limit is set at the start of the day (from wants before today);
  // what's spent on wants today comes off it, so the number goes down as you spend.
  const todayKey = todayStr()
  const wantsToday = monthTx.filter((tx) => tx.group === 'wants' && tx.date === todayKey && !tx.is_payment).reduce((s, tx) => s + Number(tx.amount || 0), 0)
  const safeStart = computeSafeToSpendToday(monthlyIncome, monthlyNeedsBudget, byGroup.wants - wantsToday, new Date(), {
    needsSpent: byGroup.needs,
    // Rent, a card payment… due later this month with a reminder set.
    upcomingBills,
    // Pay-yourself-first and the goal's share come off the top — or what was
    // actually set aside, if more.
    savingsReserve: Math.max(pyfMonthly + goalReserve, byGroup.savings),
  })
  const safeToday = { ...safeStart, safePerDay: safeStart.safePerDay - wantsToday }
  const freeNow = cashNow - cardsOwed - upcomingBills - taxReserve
  const freePerDay = freeNow / safeStart.daysRemaining

  const billsFromNeeds = Object.entries(settings?.needs_budget || {})
    .filter(([, amount]) => amount > 0)
    .map(([key, amount]) => ({ billId: `needs:${key}`, label: billLabel(key, lang), amount }))
  const billsFromDebts = (debts || [])
    .filter((d) => (d.min_payment || 0) > 0)
    .map((d) => {
      const kind = getDebtKind(user, d.id)
      return { billId: `debt:${d.id}`, label: kind ? `${debtKindLabel(kind, lang)}: ${d.name}` : t('bills.debtLabel', { name: d.name }), amount: d.min_payment }
    })
  // Credit cards: as soon as spending is logged on one, its running balance
  // (see lib/creditCards.computeAccountBalance) shows up here as something to
  // pay — no separate visit to /accounts needed to notice it's owed.
  const billsFromCards = (accounts || [])
    .filter((a) => a.type === 'credit')
    .map((a) => {
      const balance = computeAccountBalance(a, transactions)
      const dueDate = a.due_day ? nextDateForDay(a.due_day) : null
      const due = dueDate ? daysUntil(dueDate) : null
      return { billId: `card:${a.id}`, label: t('bills.cardLabel', { name: a.name }), amount: balance, due }
    })
    .filter((b) => b.amount > 0)
  const bills = [...billsFromNeeds, ...billsFromDebts, ...billsFromCards]


  const coachAction = getCoachAction({ settings, transactions, goals, debts, lang, checkedInToday })

  const displayName = user?.user_metadata?.full_name || user?.user_metadata?.name || user?.email?.split('@')[0] || ''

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
          action={
            <Link to="/onboarding">
              <Button icon={ArrowRight} className="!w-auto px-5">{t('common.next')}</Button>
            </Link>
          }
        />
      </div>
    )
  }

  const reviewCount = transactions.filter((x) => x.needs_review).length

  return (
    <div className="home-reference flex flex-col min-h-[100svh] max-w-app mx-auto w-full">
      <HabitTipModal tip={habitTip} lang={lang} onClose={closeHabitTip} />
      <TourGuide
        userId={user?.id}
        context={context}
        screenKey="dashboard"
        steps={TOURS.dashboard}
        lang={lang}
        active={tourActive}
        onActiveChange={setTourActive}
        autoStart={!welcome.pending && !tourLater}
      />
      {welcome.pending && (
        <WelcomeModal
          onStart={() => { welcome.close(); setTourActive(true) }}
          onLater={() => { welcome.close(); setTourLater(true) }}
        />
      )}
      <header className="home-heading">
        <div className="home-greeting">
          <p>{t('home.welcome')}</p>
          <h1>{displayName}</h1>
          <div data-tour="dash-quote"><DailyQuoteCard inline /></div>
        </div>
        <div className="home-toolbar">
          <span>{context === 'personal' ? t('topbar.personal') : t('topbar.business')}</span>
          <div className="flex items-center gap-2">
            <button type="button" aria-label={t('home.tour')} onClick={() => setTourActive(true)} className="home-tool"><Compass size={16} /></button>
            <FeedbackButton inline />
            <Link to="/settings" aria-label={t('topbar.settings')} className="home-tool"><Settings size={16} /></Link>
          </div>
        </div>
      </header>
      <div className="dashboard-content flex-1 px-5 py-3 space-y-4">
        {reviewCount > 0 && (
          <Link to="/review" className="glass rounded-[18px] px-4 py-3 flex items-center gap-2.5 text-sm font-medium">
            <HelpCircle size={18} className="text-wants shrink-0" />
            <span className="flex-1">{t('review.banner', { n: reviewCount })}</span>
            <ArrowRight size={16} className="text-muted" />
          </Link>
        )}
        <LearnCard onDashboardTour={() => setTourActive(true)} />
        <PathCard transactions={transactions} settings={settings} debts={debts} goals={goals} />
        <div data-tour="dash-coach"><CoachLink /></div>
        <GoalVisionBanner goal={goals[0]} />
{hasBank ? (
          <Card data-tour="dash-safe-to-spend" className="balance-hero !p-6">
            <div className="flex items-center gap-3">
              <IconCircle icon={Wallet} className="bg-primary/10 text-primary !rounded-full" size={38} iconSize={18} />
              <p className="text-sm text-white/80">{t('free.title')}</p>
            </div>
            <div className="flex items-center justify-between gap-3 mt-5">
              <p className={`metric-hero font-num ${freeNow < 0 ? 'text-wants' : 'text-text'}`}>{fmt(freeNow)}</p>
              <Link to="/transactions" aria-label={t('tx.all')} className="glass rounded-full w-11 h-11 flex items-center justify-center text-primary shrink-0"><ArrowRight size={19} /></Link>
            </div>
            {freeNow >= 0
              ? <p className="text-sm mt-3">{t('free.perDay', { amt: fmt(freePerDay), n: safeStart.daysRemaining })}</p>
              : <p className="text-xs text-wants mt-3 leading-relaxed">{t('free.neg')}</p>}
            <p className="text-xs text-muted mt-3 leading-relaxed">
              {t('free.breakdown', { cash: fmt(cashNow) })}
              {cardsOwed > 0 ? ` − ${t('free.minusCards', { amt: fmt(cardsOwed) })}` : ''}
              {upcomingBills > 0 ? ` − ${t('free.minusBills', { amt: fmt(upcomingBills) })}` : ''}
              {taxReserve > 0 ? ` − ${t('free.minusTax', { amt: fmt(taxReserve) })}` : ''}
              {balanceAt ? ` · ${t('free.asOf', { time: new Date(balanceAt).toLocaleString(lang, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) })}` : ''}
            </p>
          </Card>
        ) : (
        <Card data-tour="dash-safe-to-spend" className="balance-hero !p-6">
          <div className="flex items-center gap-3">
            <IconCircle icon={Wallet} className="bg-primary/10 text-primary !rounded-full" size={38} iconSize={18} />
            <p className="text-sm text-white/80">{monthlyIncome > 0 ? t('dashboard.safeToSpend') : t('dashboard.moneyLeft')}</p>
          </div>
          <div className="flex items-center justify-between gap-3 mt-5">
            <p className={`metric-hero font-num ${(monthlyIncome > 0 ? safeToday.safePerDay : totalBalance) < 0 ? 'text-wants' : 'text-text'}`}>{fmt(monthlyIncome > 0 ? safeToday.safePerDay : totalBalance)}</p>
            <Link to="/entry" aria-label={t('nav.entry')} className="glass rounded-full w-11 h-11 flex items-center justify-center text-primary shrink-0"><ArrowRight size={19} /></Link>
          </div>
          {monthlyIncome > 0
            ? <p className="text-xs text-muted mt-4 leading-relaxed">{safeToday.safePerDay >= 0 ? `${t('dashboard.safeToSpendHintOk')} (${safeToday.daysRemaining} ${daysWord(safeToday.daysRemaining, lang)})` : t('dashboard.safeToSpendHintNeg')}</p>
            : <p className="text-xs text-muted mt-4 leading-relaxed">{t('dashboard.noIncomeYetHint')}</p>}
        </Card>
        )}
        <Card className="flow-card !p-4" data-tour="dash-money-flow">
          <p className="text-[10.5px] font-bold tracking-wide text-muted uppercase mb-3">{t('dashboard.moneyFlowTitle')}</p>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <p className="text-[10px] text-muted uppercase tracking-wide">{t('dashboard.moneyIn')}</p>
              <p className="text-lg font-bold font-num text-savings mt-1 truncate">{fmt(realIncomeThisMonth)}</p>
            </div>
            <div>
              <p className="text-[10px] text-muted uppercase tracking-wide">{t('dashboard.moneyOut')}</p>
              <p className="text-lg font-bold font-num text-needs mt-1 truncate">{fmt(realExpenseThisMonth)}</p>
            </div>
            <div>
              <p className="text-[10px] text-muted uppercase tracking-wide">{t('dashboard.moneyLeft')}</p>
              <p className={`text-lg font-bold font-num mt-1 truncate ${moneyLeftTotal < 0 ? 'text-wants' : 'text-text'}`}>{fmt(moneyLeftTotal)}</p>
              {carryover !== 0 && <p className="text-[10px] text-muted mt-0.5 truncate">{t('dashboard.carryover', { amount: fmt(carryover) })}</p>}
            </div>
          </div>
        </Card>

        <Card className="!p-4 space-y-3" data-tour="dash-waterfall">
          <p className="text-[10.5px] font-bold tracking-wide text-muted uppercase">{t('waterfall.title')}</p>
          {realIncomeThisMonth + Math.max(0, carryover) <= 0 ? (
            <p className="text-sm text-muted leading-relaxed">{t('waterfall.noIncome')}</p>
          ) : (
            <>
              {[
                { key: 'base', label: t('waterfall.base'), tier: waterfall.base, color: 'bg-needs' },
                { key: 'pyf', label: t('waterfall.pyf', { step: pathStepKey ? t(`path.step.${pathStepKey}`) : '' }), tier: waterfall.pyf, color: 'bg-savings' },
                { key: 'goal', label: topGoal ? t('waterfall.goal', { name: topGoal.name }) : t('waterfall.noGoal'), tier: waterfall.goal, color: 'bg-primary' },
              ].filter((row) => row.tier.target > 0 || row.key === 'base').map((row) => (
                <div key={row.key} className="space-y-1.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <p className="text-sm min-w-0 truncate">{row.label}</p>
                    <p className={`text-xs font-num shrink-0 ${row.tier.done ? 'text-savings' : 'text-muted'}`}>
                      {row.tier.target <= 0 ? t('waterfall.setBase') : row.tier.done ? t('waterfall.done') : t('waterfall.need', { amt: fmt(row.tier.missing) })}
                    </p>
                  </div>
                  {row.tier.target > 0 && <ProgressBar pct={(row.tier.filled / row.tier.target) * 100} colorClass={row.color} />}
                </div>
              ))}
              <div className="flex items-baseline justify-between gap-2 pt-1 border-t border-border">
                <p className="text-sm">{t('waterfall.free')}</p>
                <p className="text-sm font-semibold font-num">{fmt(waterfall.free)}</p>
              </div>
              <p className="text-xs text-muted leading-relaxed">
                {waterfall.next
                  ? t('waterfall.next', { tier: waterfall.next === 'base' ? t('waterfall.baseShort') : waterfall.next === 'pyf' ? t('waterfall.pyfShort') : t('waterfall.goalShort') })
                  : t('waterfall.allDone')}
              </p>
            </>
          )}
        </Card>

        {coachAction && transactions.length >= 3 && (
          <Card className={`coach-card next-step-card !p-5 overflow-hidden ${coachAction.tone === 'warn' ? '!border-wants/25' : coachAction.tone === 'good' ? '!border-savings/25' : '!border-primary/25'}`}>
            <div className="flex items-start gap-3">
              <IconCircle
                icon={Sparkles}
                size={40}
                iconSize={18}
                className={coachAction.tone === 'warn' ? 'bg-wants/10 text-wants' : coachAction.tone === 'good' ? 'bg-savings/10 text-savings' : 'bg-primary/10 text-primary'}
              />
              <div className="flex-1 min-w-0">
                <p className="text-[10px] uppercase tracking-[.11em] text-muted font-semibold">{coachAction.eyebrow}</p>
                <p className="next-step-title mt-1.5">{coachAction.title}</p>
                <p className="next-step-copy text-muted mt-2">{coachAction.text}</p>
                <Link to={coachAction.to} className="inline-flex items-center gap-1.5 text-sm text-primary font-semibold mt-3">
                  {coachAction.action} <ArrowRight size={14} />
                </Link>
              </div>
            </div>
          </Card>
        )}

        <Card className="home-habit" data-tour="dash-streak">
          <div className="home-habit-stat">
            <Flame size={23} strokeWidth={1.5} />
            <div><p className="home-streak-number">{streak} {daysWord(streak, lang)}</p><p className="home-caption">{t('dashboard.streakLabel')} <InfoTag>{t('dashboard.streakInfo')}</InfoTag></p>{last7 > 0 && <p className="home-caption">{t('dashboard.last7', { n: last7 })}</p>}</div>
          </div>
          <div className="home-checkin">
            <p>{t('dashboard.checkinPrompt')}</p>
            {checkedInToday ? (
              <p className="text-savings">{t('dashboard.checkedIn')}</p>
            ) : checkinAsking ? (
              <div className="space-y-1.5">
                <input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="any"
                  autoFocus
                  value={checkinAmount}
                  onChange={(e) => setCheckinAmount(e.target.value)}
                  placeholder={t('dashboard.checkinAmountPlaceholder')}
                  className="w-full bg-surface2 border border-border rounded-lg px-3 py-2.5 text-[15px] outline-none focus:border-primary"
                />
                {accounts?.length > 0 && (
                  <AccountPicker label={t('entry.accountLabelFrom')} emptyLabel={t('entry.accountNone')} accounts={accounts} value={checkinFrom ?? getPayFrom(user.id, context, accounts)} onChange={setCheckinFrom} t={t} />
                )}
                <div className="flex gap-1.5">
                  <Button type="button" disabled={checkinBusy || !(parseFloat(checkinAmount) > 0)} onClick={handleCheckIn}>
                    {checkinBusy ? t('common.saving') : t('common.save')}
                  </Button>
                  <Button type="button" variant="secondary" onClick={handleCheckInNoAmount}>{t('dashboard.checkinSkipAmount')}</Button>
                </div>
              </div>
            ) : checkinSkipped ? (
              <p className="text-muted">{t('dashboard.checkinLater')}</p>
            ) : (
              <div className="flex gap-1.5">
                <Button type="button" onClick={handleCheckIn}>{t('dashboard.checkinYes')}</Button>
                <Button type="button" variant="secondary" onClick={() => setCheckinSkipped(true)}>{t('dashboard.checkinNo')}</Button>
              </div>
            )}
          </div>
        </Card>

        <div className="grid grid-cols-2 gap-3">
          <StatTile label={t('dashboard.income')} value={fmt(monthlyIncome)} valueClassName="text-income" icon={Wallet} iconClassName="metric-orb-income" />
          <StatTile
            label={<span className="inline-flex items-center gap-1">{t('dashboard.needsBudget')} <InfoTag>{t('dashboard.needsBudgetInfo')}</InfoTag></span>}
            value={fmt(monthlyNeedsBudget)}
            icon={ShieldCheck}
            iconClassName="metric-orb-expense"
          />
          <StatTile label={t('dashboard.spentNeeds')} value={fmt(spentNeeds)} valueClassName="text-needs" icon={TrendingDown} iconClassName="metric-orb-expense" />
          {/* With no income logged yet, free money is just "minus your whole
              budget" — a red scare number on day one that means nothing. */}
          <StatTile
            label={<span className="inline-flex items-center gap-1">{t('dashboard.freeMoney')} <InfoTag>{t('dashboard.freeMoneyInfo')}</InfoTag></span>}
            value={monthlyIncome > 0 ? fmt(freeMoney) : '—'}
            valueClassName={monthlyIncome > 0 && freeMoney < 0 ? 'text-wants' : 'text-savings'}
            icon={PiggyBank}
            iconClassName="metric-orb-income"
          />
        </div>

        <Card className="bills-card space-y-3" data-tour="dash-bills">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-semibold">{t('bills.title')}</p>
            <button type="button" className="text-xs text-primary py-3" onClick={() => setEditingBills(true)}>{t('bills.edit')}</button>
          </div>
          {!bills.length && <p className="text-xs text-muted">{t('bills.empty')}</p>}
          <div className="space-y-2">
            {bills.map((b) => (
              <div key={b.billId} className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-medium truncate">{b.label}</p>
                  <p className="text-xs text-muted">
                    {fmt(b.amount)}
                    {b.due !== undefined && b.due !== null && (
                      <span className={b.due < 0 ? 'text-wants font-medium' : ''}>
                        {' · '}{b.due < 0 ? t('bills.cardOverdue') : t('bills.cardDueIn', { n: b.due })}
                      </span>
                    )}
                  </p>
                </div>
                <ReminderButton billId={b.billId} label={b.label} amount={b.amount} />
              </div>
            ))}
          </div>
          <p className="text-[11px] text-muted leading-relaxed">{t('bills.notifNote')}</p>
        </Card>

        <Link to="/bills" className="block">
          <Card className="!p-3.5 flex items-center gap-3 hover:border-primary/50">
            <IconCircle icon={CalendarClock} className="bg-primary/10 text-primary" size={38} iconSize={17} />
            <div className="flex-1 min-w-0">
              <p className="font-semibold text-sm">{t('billsx.cardTitle')}</p>
              {recurringRows.length ? (
                recurringRows.slice(0, 2).map(({ bill, daysLeft }) => (
                  <p key={bill.id} className={`text-xs mt-0.5 truncate ${daysLeft < 0 ? 'text-wants font-medium' : daysLeft <= 3 ? 'text-primary font-medium' : 'text-muted'}`}>
                    {t('billsx.cardNext', {
                      name: bill.name,
                      amt: fmt(bill.amount),
                      when: daysLeft < 0 ? t('billsx.overdue', { n: -daysLeft }) : daysLeft === 0 ? t('billsx.today') : daysLeft === 1 ? t('billsx.tomorrow') : t('billsx.inDays', { n: daysLeft }),
                    })}
                  </p>
                ))
              ) : (
                <p className="text-xs text-muted mt-0.5">{t('billsx.cardEmpty')}</p>
              )}
            </div>
            <ArrowRight size={16} className="text-muted shrink-0" />
          </Card>
        </Link>

        <Link to="/ious" className="block">
          <Card className="!p-3.5 flex items-center gap-3 hover:border-primary/50">
            <IconCircle icon={HandCoins} className="bg-savings/10 text-savings" size={38} iconSize={17} />
            <div className="flex-1 min-w-0">
              <p className="font-semibold text-sm">{t('ious.cardTitle')}</p>
              <p className="text-xs text-muted mt-0.5">
                {openIous.length ? t('ious.cardSummary', { owed: fmt(owedToMe), owe: fmt(iOwe) }) : t('ious.cardEmpty')}
              </p>
            </div>
            <ArrowRight size={16} className="text-muted shrink-0" />
          </Card>
        </Link>

        <Link to="/accounts" className="block">
          <Card data-tour="dash-accounts" className="accounts-link !p-3.5 flex items-center gap-3 hover:border-primary/50">
            <IconCircle icon={Landmark} className="bg-primary/10 text-primary" size={38} iconSize={17} />
            <div className="flex-1 min-w-0">
              <p className="font-semibold text-sm">{t('accounts.entryTitle')}</p>
              {moneyPiles.length > 0 ? (
                <div className="flex flex-wrap gap-x-3 gap-y-0.5 mt-1">
                  {moneyPiles.map((p) => (
                    <span key={p.kind} className="text-xs text-muted">
                      {t(`accounts.pile.${p.kind}`)}{' '}
                      <span className={`font-num font-semibold ${p.kind === 'credit' ? (p.amount > 0 ? 'text-wants' : 'text-text') : p.amount < 0 ? 'text-wants' : 'text-text'}`}>
                        {p.kind === 'credit' && p.amount > 0 ? '−' : ''}{fmt(p.amount)}
                      </span>
                    </span>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-muted mt-0.5">{t('accounts.entrySubtitle')}</p>
              )}
            </div>
            <ArrowRight size={16} className="text-muted shrink-0" />
          </Card>
        </Link>

        <Link to="/debts" className="block">
          <Card data-tour="dash-debts" className="!p-3.5 flex items-center gap-3 hover:border-primary/50">
            <IconCircle icon={CreditCard} className="bg-wants/10 text-wants" size={38} iconSize={17} />
            <div className="flex-1 min-w-0">
              <p className="font-semibold text-sm">{t('debts.title')}</p>
              <p className="text-xs text-muted mt-0.5">
                {openDebtTotal > 0
                  ? <><span className="font-num font-semibold text-wants">{fmt(openDebtTotal)}</span> · {t('debts.linkSubtitle')}</>
                  : t('debts.emptySubtitle')}
              </p>
            </div>
            <ArrowRight size={16} className="text-muted shrink-0" />
          </Card>
        </Link>

        <SpendingCalendar transactions={transactions} />
        <Link to="/transactions" className="glass rounded-[18px] px-4 py-3 flex items-center gap-2.5 text-sm font-medium">
          <span className="flex-1">{t('tx.all')}</span>
          <ArrowRight size={16} className="text-muted" />
        </Link>

        <Card data-tour="dash-chart" className="chart-card !p-4 space-y-4">
          <div className="flex items-center justify-between">
            <button type="button" onClick={() => setMonthOffset((o) => o - 1)} className="text-muted p-1">
              <ChevronLeft size={17} />
            </button>
            <p className="text-sm font-semibold capitalize">
              {chartMonthDate.toLocaleDateString(MONTH_FMT[lang] || 'en-US', { month: 'short', year: 'numeric' })}
            </p>
            <button
              type="button"
              onClick={() => setMonthOffset((o) => Math.min(0, o + 1))}
              disabled={monthOffset >= 0}
              className="text-muted p-1 disabled:opacity-30"
            >
              <ChevronRight size={17} />
            </button>
          </div>

          <div className="segmented-control flex bg-surface2 rounded-lg p-1 border border-border">
            {['income', 'expenses'].map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setChartTab(tab)}
                className={`flex-1 flex flex-col items-center py-1.5 rounded-md text-xs font-semibold transition-all ${chartTab === tab ? 'segment-active text-text' : 'text-muted'}`}
              >
                <span>{t(`dashboard.chartTab_${tab}`)}</span>
                <span className="font-num text-[13px] mt-0.5">{fmt(tab === 'income' ? chartIncomeTotal : chartExpenseTotal)}</span>
              </button>
            ))}
          </div>

          {activePieData.length > 0 ? (
            <>
              <div className="chart-orbit h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={activePieData}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={54}
                      outerRadius={67}
                      strokeWidth={1.25}
                      stroke="rgb(var(--color-surface))"
                      onClick={(d) => setDrilldown({ group: d.group, key: d.key, name: d.name, total: d.value })}
                      style={{ cursor: 'pointer' }}
                      label={false}
                      labelLine={false}
                    >
                      {activePieData.map((d) => (
                        <Cell key={`${d.group}:${d.key}`} fill={d.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(v) => fmt(v)}
                      contentStyle={{ borderRadius: 12, border: '1px solid rgb(var(--color-border))', background: 'rgb(var(--color-surface))', fontSize: 13 }}
                    />
                  </PieChart>
                </ResponsiveContainer>
                <div className="chart-orbit-core" aria-hidden="true">
                  <span>{chartTab === 'income' ? t('dashboard.chartTab_income') : t('dashboard.chartTab_expenses')}</span>
                  <strong className={chartTab === 'income' ? 'text-income' : 'text-needs'}>{fmt(chartTab === 'income' ? chartIncomeTotal : chartExpenseTotal)}</strong>
                </div>
              </div>

              <div className="divide-y divide-border">
                {activePieData.map((d) => (
                  <button
                    key={`${d.group}:${d.key}`}
                    type="button"
                    onClick={() => setDrilldown({ group: d.group, key: d.key, name: d.name, total: d.value })}
                    className="w-full flex items-center gap-3 py-2.5 text-left"
                  >
                    <span
                      className="text-xs font-bold rounded-lg px-2 py-1 shrink-0 text-black/80 font-num"
                      style={{ background: d.color }}
                    >
                      {Math.round(d.pct)}%
                    </span>
                    <span className="flex-1 text-sm font-medium truncate">{d.name}</span>
                    <span className="text-sm font-semibold font-num shrink-0">{fmt(d.value)}</span>
                  </button>
                ))}
              </div>
            </>
          ) : (
            <p className="text-xs text-muted text-center py-4">
              {chartTab === 'income' ? t('dashboard.noIncomeThisMonth') : t('dashboard.drilldownEmpty')}
            </p>
          )}
        </Card>

        {drilldown && (
          <Card className="space-y-2.5">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-semibold">{drilldown.name}</p>
                <p className="text-xs text-muted">{t('dashboard.drilldownTotal', { amt: fmt(drilldown.total) })}</p>
              </div>
              <button onClick={() => setDrilldown(null)} type="button" className="text-xs text-muted">✕</button>
            </div>
            {drilldownSubs.length > 0 ? (
              <div className="space-y-2">
                {drilldownSubs.map((s) => (
                  <div key={s.name} className="flex items-center justify-between text-sm">
                    <span className="flex items-center gap-1 text-muted">
                      {s.name}
                      {s.hint && <InfoTag>{s.hint}</InfoTag>}
                    </span>
                    <span className="font-medium">{fmt(s.value)}</span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-muted">{t('dashboard.drilldownEmpty')}</p>
            )}
          </Card>
        )}

        <Card className="goal-hero-card">
          <div className="flex items-center justify-between mb-3">
            <p className="text-sm font-semibold">{t('dashboard.mainGoalTitle')}</p>
            <Link to="/goals" className="text-xs text-primary font-semibold flex items-center gap-0.5">
              {t('dashboard.allGoals')} <ArrowRight size={12} />
            </Link>
          </div>
          {topGoal ? (
            <div className="space-y-3">
              <div className="flex items-center gap-3">
                <IconCircle icon={Target} className="bg-primary/10 text-primary" size={36} iconSize={17} />
                <div className="flex-1 min-w-0">
                  <p className="font-semibold truncate">{topGoal.name}</p>
                  <p className="text-xs text-muted">{t('common.savedOfTarget', { saved: fmt(topGoal.saved_amount), target: fmt(topGoal.target_amount) })}</p>
                </div>
              </div>
              <BatteryProgress pct={topGoalPlan.progressPct} label={t('common.daysLeftLabel', { n: topGoalPlan.daysLeft })} />
              {topGoalPlan.overdue ? (
                <Link to="/goals" className="block text-xs text-text font-medium bg-wants/10 rounded-lg px-2.5 py-2">
                  {t('goals.overdue', { amt: fmt(topGoalPlan.remaining) })}
                </Link>
              ) : topGoalPlan.hasGap ? (
                <p className="text-xs text-text font-medium flex items-start gap-1.5 bg-wants/10 rounded-lg px-2.5 py-2">
                  <Compass size={13} className="shrink-0 mt-0.5 text-wants" />
                  {t('dashboard.gapMessage')} — {t('dashboard.gapAmount', { amt: fmt(topGoalPlan.dailyGap) })}. {t('dashboard.gapMessageTail')}
                </p>
              ) : (
                <p className="text-xs text-savings font-medium bg-savings/10 rounded-lg px-2.5 py-2">
                  {t('dashboard.okMessage')}
                </p>
              )}
            </div>
          ) : (
            <Link to="/goals" className="text-sm text-primary font-semibold flex items-center gap-1">
              {t('dashboard.createFirstGoal')} <ArrowRight size={14} />
            </Link>
          )}
        </Card>
      </div>
      {editingBills && <EssentialPaymentsEditor key={user.id + ':' + context} settings={settings} onSaved={setSettings} onClose={() => setEditingBills(false)} />}
    </div>
  )
}
