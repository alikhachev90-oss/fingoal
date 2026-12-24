import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import TopBar from '../components/TopBar'
import { Button, Input, Card } from '../components/UI'
import { useApp } from '../context/AppContext'
import * as db from '../lib/db'
import { suggestCategories, categoryTree, findCategory, pickLang, subLabel, customKey } from '../lib/categories'
import { addCustomCategory, addCustomSub, removeCustomCategory, removeCustomSub } from '../lib/customCategories'
import InfoTag from '../components/InfoTag'
import { computePath, saveRate, HIGH_RATE } from '../lib/path'
import { computeMoneyStats, freedomDays } from '../lib/formula'
import { daysWord } from '../i18n/strings'
import { computeAccountBalance } from '../lib/creditCards'
import { setCardReminder } from '../lib/cardReminders'
import { syncServerReminders } from '../lib/serverReminders'
import { computeGoalPlan, daysSavedByAmount, crossedMilestone, deriveMonthlyIncome, carryoverFromPreviousMonths } from '../lib/finance'
import { parseQuickEntry } from '../lib/aiInsights'
import { Wand2, X } from 'lucide-react'
import { todayStr } from '../lib/dates'
import { useDataVersion } from '../lib/useDataVersion'
import { computeWaterfall } from '../lib/waterfall'
import { getReminders, upcomingBillsThisMonth } from '../lib/reminders'
import TourGuide from '../components/TourGuide'
import AccountPicker from '../components/AccountPicker'
import { TOURS } from '../lib/tours'
import { fmtMoney } from '../lib/money'

// The default Cash account is created once, even if the screen loads twice
// at the same moment (a reload right after the first write used to race it
// into two "Cash" accounts).
const creatingCash = {}
function ensureCash(userId, context, name) {
  const k = `${userId}:${context}`
  creatingCash[k] ||= db.upsertAccount(userId, context, { name, type: 'cash' })
  return creatingCash[k]
}

export default function EntryScreen() {
  const { user, setUser, context, t, lang } = useApp()
  // Reload when something is logged on another tab (they stay mounted).
  const dataVersion = useDataVersion()
  const navigate = useNavigate()

  const [amount, setAmount] = useState('')
  const [date, setDate] = useState(todayStr())
  // Whether the date was picked by hand — if not, it follows the calendar
  // (the screen stays mounted for days, so "today" at mount goes stale).
  const [dateTouched, setDateTouched] = useState(false)
  const [comment, setComment] = useState('')
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState(null) // {group,key,sub,label,explanation}
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [saveError, setSaveError] = useState('')
  const [milestoneHit, setMilestoneHit] = useState(null)
  const [topGoal, setTopGoal] = useState(null)
  const [settings, setSettings] = useState(null)
  const [quickText, setQuickText] = useState('')
  const [quickResult, setQuickResult] = useState(null)
  const [roundUp, setRoundUp] = useState(true)
  const [roundUpNote, setRoundUpNote] = useState(null)
  // Pay yourself first: on by default, because the default is what people
  // keep (Madrian & Shea — 71% stayed with the saving they were enrolled in).
  const [payFirst, setPayFirst] = useState(true)
  const [goalAuto, setGoalAuto] = useState(true)
  // Spending on a credit card: on by default, remind every day to pay it off.
  const [cardRemind, setCardRemind] = useState(true)
  const [debts, setDebts] = useState([])
  const [pendingCat, setPendingCat] = useState(null) // {group,key} — waiting for a sub pick
  const [accounts, setAccounts] = useState([])
  const [accountId, setAccountId] = useState('')
  const [type, setType] = useState('expense') // 'income' | 'expense' | 'transfer'
  const [fromAccountId, setFromAccountId] = useState('')
  const [toAccountId, setToAccountId] = useState('')
  const [recentComments, setRecentComments] = useState([])
  const [recentTransactions, setRecentTransactions] = useState([])
  const [creatingAccountFor, setCreatingAccountFor] = useState(null) // 'main' | 'from' | 'to' | null
  const [newAccName, setNewAccName] = useState('')
  const [newAccType, setNewAccType] = useState('cash')
  const [creatingAccount, setCreatingAccount] = useState(false)
  // One payout that landed in several places at once (part cash, part a
  // check, part a transfer): each row is {accountId, amount}. null = a single
  // account, the usual case.
  const [split, setSplit] = useState(null)
  // Bumped after adding/removing your own category so the grid redraws.
  const [catsVersion, setCatsVersion] = useState(0)
  const [newCatFor, setNewCatFor] = useState(null) // group getting a new category
  const [newSubFor, setNewSubFor] = useState(false) // pendingCat getting a new sub
  const [newCatName, setNewCatName] = useState('')

  useEffect(() => {
    const sync = () => { if (document.visibilityState === 'visible' && !dateTouched) setDate(todayStr()) }
    document.addEventListener('visibilitychange', sync)
    return () => document.removeEventListener('visibilitychange', sync)
  }, [dateTouched])

  // After a save the screen stays mounted behind the others — clear it, so
  // coming back shows an empty form, not the last entry waiting to be saved twice.
  function resetForm() {
    setAmount('')
    setComment('')
    setQuery('')
    setSelected(null)
    setPendingCat(null)
    setSplit(null)
    setQuickText('')
    setQuickResult(null)
    setSaved(false)
    setSaveError('')
    setRoundUpNote(null)
    setMilestoneHit(null)
    setPayFirst(true)
    setCardRemind(true)
    setDate(todayStr())
    setDateTouched(false)
  }

  function finishSave(delay) {
    setTimeout(() => {
      navigate('/dashboard', { replace: true })
      resetForm()
    }, delay)
  }

  function changeType(next) {
    setType(next)
    setSelected(null)
    setPendingCat(null)
    setQuery('')
    setSaved(false)
    if (next === 'transfer') setSplit(null)
  }

  const total = parseFloat(amount) || 0
  const splitSum = split ? split.reduce((s, row) => s + (parseFloat(row.amount) || 0), 0) : 0
  const splitLeft = Math.round((total - splitSum) * 100) / 100
  const splitReady = !split || (
    split.length > 0 &&
    split.every((row) => row.accountId && (parseFloat(row.amount) || 0) > 0) &&
    Math.abs(splitLeft) < 0.005
  )

  function startSplit() {
    // The first part starts as everything on the account already picked; the
    // second takes whatever is left, so typing the first number is enough.
    const other = accounts.find((a) => a.id !== accountId)
    setSplit([
      { accountId, amount: amount || '' },
      { accountId: other?.id || '', amount: '' },
    ])
  }

  // The last part is always "whatever is left", so only the others need typing.
  function fillRest(rows, sum) {
    if (!(sum > 0)) return rows
    const others = rows.slice(0, -1).reduce((s, row) => s + (parseFloat(row.amount) || 0), 0)
    const rest = Math.round((sum - others) * 100) / 100
    return [...rows.slice(0, -1), { ...rows[rows.length - 1], amount: rest > 0 ? String(rest) : '' }]
  }

  function updateSplit(i, patch) {
    setSplit((rows) => {
      const next = rows.map((row, j) => (j === i ? { ...row, ...patch } : row))
      return 'amount' in patch && i < next.length - 1 ? fillRest(next, total) : next
    })
  }

  function stopSplit() {
    if (split?.[0]?.accountId) setAccountId(split[0].accountId)
    setSplit(null)
  }

  function changeAmount(value) {
    setAmount(value)
    // A new total keeps the typed parts and lets the last one absorb it.
    setSplit((rows) => (rows ? fillRest(rows, parseFloat(value) || 0) : rows))
  }

  function addSplitRow() {
    const used = new Set(split.map((row) => row.accountId))
    const free = accounts.find((a) => !used.has(a.id))
    // In before the last one, which stays the remainder.
    setSplit((rows) => [...rows.slice(0, -1), { accountId: free?.id || '', amount: '' }, rows[rows.length - 1]])
  }

  function removeSplitRow(i) {
    setSplit((rows) => {
      const next = rows.filter((_, j) => j !== i)
      if (next.length <= 1) {
        if (next[0]?.accountId) setAccountId(next[0].accountId)
        return null
      }
      return fillRest(next, total)
    })
  }

  // Which top-level category groups this tab offers — income tab only shows
  // the income group, expense tab shows everything that spends cash (needs,
  // wants, savings all reduce the account balance the same way).
  const visibleGroups = useMemo(
    () => Object.entries(categoryTree()).filter(([group]) => (type === 'income' ? group === 'income' : group !== 'income')),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [type, catsVersion],
  )

  useEffect(() => {
    if (!user) return
    db.listGoals(user.id, context).then((goals) => setTopGoal(goals?.[0] || null))
    db.listDebts(user.id, context).then(setDebts).catch(() => setDebts([]))
    db.getSettings(user.id, context).then(setSettings)
    // A default Cash source always exists so the account picker below has
    // something to offer even before the user adds a card/bank account.
    db.listAccounts(user.id, context).then(async (list) => {
      const resolved = list.length === 0 ? [await ensureCash(user.id, context, t('accounts.cash'))] : list
      setAccounts(resolved)
      // Default to the first account rather than "don't specify": money filed
      // against no account never reaches any balance, so leaving the picker
      // empty by default made logged money quietly vanish from the totals.
      setAccountId((current) => current || resolved[0]?.id || '')
    })
    // "Comment with memory": suggest comments the person has already typed
    // before (e.g. a recurring income source or vendor name), so retyping
    // the same note is a tap away instead of full re-entry every time.
    db.listTransactions(user.id, context).then((txs) => {
      setRecentTransactions(txs)
      const seen = new Set()
      const recent = []
      for (const tx of txs) {
        const c = (tx.comment || '').trim()
        if (!c || seen.has(c)) continue
        seen.add(c)
        recent.push(c)
        if (recent.length >= 25) break
      }
      setRecentComments(recent)
    }).catch(() => { setRecentTransactions([]); setRecentComments([]) })
  }, [user, context, dataVersion])

  function startCreateAccount(target) {
    setCreatingAccountFor(target)
    setNewAccName('')
    setNewAccType('cash')
  }

  async function submitCreateAccount() {
    if (!newAccName.trim()) return
    setCreatingAccount(true)
    try {
      const created = await db.upsertAccount(user.id, context, { name: newAccName.trim(), type: newAccType })
      setAccounts((prev) => [...prev, created])
      if (creatingAccountFor === 'from') setFromAccountId(created.id)
      else if (creatingAccountFor === 'to') setToAccountId(created.id)
      else if (creatingAccountFor === 'split') setSplit((rows) => [...rows.slice(0, -1), { accountId: created.id, amount: '' }, rows[rows.length - 1]])
      else setAccountId(created.id)
      setCreatingAccountFor(null)
    } finally {
      setCreatingAccount(false)
    }
  }

  // Full match set (no cap) drives which grid buttons stay highlighted while
  // typing — a ranked top-5 dropdown would hide legitimate matches further
  // down the list, which is fine for a dropdown but wrong for "dim everything
  // that doesn't match" filtering of an always-visible grid.
  const liveMatches = useMemo(() => (query.trim() && !selected && !pendingCat ? suggestCategories(query, lang, Infinity) : null), [query, lang, selected, pendingCat])
  const matchedKeys = useMemo(() => (liveMatches ? new Set(liveMatches.map((m) => `${m.group}:${m.key}`)) : null), [liveMatches])

  function pickSuggestion(s) {
    const subDisplay = s.sub ? subLabel(s.group, s.key, s.sub, lang) : null
    setSelected({ ...s, sub: s.sub, subDisplay })
    setQuery(subDisplay ? `${s.label} → ${subDisplay}` : s.label)
  }

  function runQuickParse() {
    const parsed = parseQuickEntry(quickText, lang)
    setQuickResult(parsed)
    if (parsed?.amount) setAmount(String(parsed.amount))
    if (parsed?.suggestion) pickSuggestion(parsed.suggestion)
    if (!comment && quickText.trim()) setComment(quickText.trim())
  }

  // Step 1: pick the top-level category. If it has sub-categories, wait for
  // step 2 instead of finalizing right away — this is the "what actually
  // belongs under Housing/Transport?" clarity the manual picker was missing.
  async function createCategory(group) {
    const name = await addCustomCategory(user, group, newCatName)
    setNewCatFor(null)
    setNewCatName('')
    if (!name) return
    setCatsVersion((v) => v + 1)
    finalizeManual(group, customKey(name), null)
  }

  async function createSub() {
    if (!pendingCat) return
    const name = await addCustomSub(user, pendingCat.group, pendingCat.key, newCatName)
    setNewSubFor(false)
    setNewCatName('')
    if (!name) return
    setCatsVersion((v) => v + 1)
    finalizeManual(pendingCat.group, pendingCat.key, customKey(name))
  }

  async function deleteCategory(group, key) {
    await removeCustomCategory(user, group, findCategory(group, key)?.label || '')
    setSelected(null)
    setQuery('')
    setCatsVersion((v) => v + 1)
  }

  async function deleteSub(group, key, sub) {
    await removeCustomSub(user, group, key, sub.label)
    setCatsVersion((v) => v + 1)
  }

  // Opens the sub-category step for the chosen category, so a sub of your own
  // can be added even to a category that had none.
  function addSubTo(group, key) {
    setSelected(null)
    setPendingCat({ group, key })
    setQuery(pickLang(findCategory(group, key)?.label, lang))
    setNewSubFor(true)
    setNewCatName('')
  }

  function pickManualCategory(group, key) {
    const cat = findCategory(group, key)
    if (cat.subs && cat.subs.length > 0) {
      setSelected(null)
      setPendingCat({ group, key })
      setQuery(pickLang(cat.label, lang))
      return
    }
    finalizeManual(group, key, null)
  }

  function finalizeManual(group, key, subKey) {
    const cat = findCategory(group, key)
    const label = pickLang(cat.label, lang)
    const subDisplay = subKey ? subLabel(group, key, subKey, lang) : null
    setSelected({ group, key, sub: subKey || null, subDisplay, label, explanation: null })
    setQuery(subDisplay ? `${label} → ${subDisplay}` : label)
    setPendingCat(null)
  }

  const goalPlan = useMemo(() => {
    if (!topGoal || !settings) return null
    const monthlyNeeds = Object.values(settings.needs_budget || {}).reduce((s, v) => s + (v || 0), 0)
    return computeGoalPlan(
      { targetAmount: topGoal.target_amount, savedAmount: topGoal.saved_amount, deadline: topGoal.deadline },
      { monthlyIncome: deriveMonthlyIncome(recentTransactions), monthlyNeeds },
    )
  }, [topGoal, settings, recentTransactions])

  const wantsImpactDays = useMemo(() => {
    if (!selected || selected.group !== 'wants' || !goalPlan || !amount) return null
    return daysSavedByAmount(parseFloat(amount) || 0, goalPlan.perDay)
  }, [selected, goalPlan, amount])

  async function handleTransferSave() {
    if (!amount || !fromAccountId || !toAccountId || fromAccountId === toAccountId) return
    setSaving(true)
    setSaveError('')
    try {
      await db.addTransfer(user.id, context, {
        fromAccountId,
        toAccountId,
        amount: parseFloat(amount),
        date,
        comment,
      })
      setSaved(true)
      finishSave(900)
    } catch {
      setSaveError(t('entry.saveError'))
    } finally {
      setSaving(false)
    }
  }

  async function handleSave() {
    if (type === 'transfer') return handleTransferSave()
    if (!selected || !amount || !splitReady) return
    setSaving(true)
    setSaveError('')
    try {
      const parts = split
        ? split.map((row) => ({ accountId: row.accountId, amount: parseFloat(row.amount) }))
        : [{ accountId, amount: parseFloat(amount) }]
      // One row per account, so every balance moves by exactly what it got,
      // while the category, date and note stay the same for the whole payout.
      for (const part of parts) {
        await db.addTransaction(user.id, context, {
          amount: part.amount,
          date,
          comment,
          group: selected.group,
          category_key: selected.key,
          sub: selected.sub,
          account_id: part.accountId || null,
        })
      }
      if (selected.group !== 'income' && cardRemind) {
        let touched = false
        for (const part of parts) {
          const card = accounts.find((a) => a.id === part.accountId && a.type === 'credit')
          if (!card) continue
          const owedBefore = Math.max(0, computeAccountBalance(card, recentTransactions))
          setCardReminder(user.id, card.id, { name: card.name, owed: owedBefore + part.amount })
          touched = true
        }
        if (touched) syncServerReminders(user)
      }
      let milestone = null
      if (selected.group === 'income' && payFirst && payFirstAmount > 0) {
        // The share goes where the current step of the path needs it, and
        // leaves the account the income landed in.
        await db.addTransaction(user.id, context, {
          amount: payFirstAmount,
          date,
          comment: t('entry.payFirstComment'),
          group: 'savings',
          category_key: pathNow.saveTo,
          sub: null,
          account_id: parts[0].accountId || null,
        })
        if (pathNow.saveTo === 'debt_extra' && pathNow.next) await db.payDownDebt(user.id, pathNow.next.id, payFirstAmount)
        await db.checkInToday(user.id, context)
        // Start the clock for the monthly +1% the first time it's used.
        if (!user.user_metadata?.save_rate_at) {
          db.saveUserMeta(user.id, { save_rate: rate, save_rate_at: new Date().toISOString() }).then(setUser).catch(() => {})
        }
        setRoundUpNote(`${t('entry.payFirstNote', { amt: fmtMoney(payFirstAmount, { decimals: true }), step: t(`path.step.${pathNow.key}`) })} ${freedomNote(payFirstAmount)}`)
      }
      if (selected.group === 'income' && goalAuto && goalAutoAmount > 0 && topGoal) {
        await db.addTransaction(user.id, context, {
          amount: goalAutoAmount,
          date,
          comment: `${t('dashboard.checkinComment')}: ${topGoal.name}`,
          group: 'savings',
          category_key: 'goal',
          sub: null,
          account_id: parts[0].accountId || null,
        })
        const prevPct = goalPlan?.progressPct || 0
        const updatedGoal = await db.addToGoalSavings(user.id, topGoal.id, goalAutoAmount)
        const newPct = topGoal.target_amount > 0 ? Math.min(100, Math.round(((updatedGoal?.saved_amount || 0) / topGoal.target_amount) * 100)) : 0
        milestone = crossedMilestone(prevPct, newPct)
        if (milestone) setMilestoneHit({ pct: milestone, goalName: topGoal.name })
        setRoundUpNote((note) => `${note ? `${note} ` : ''}${t('entry.goalAutoNote', { amt: fmtMoney(goalAutoAmount, { decimals: true }), name: topGoal.name })}`)
      }
      if (selected.group === 'savings' && selected.key === 'debt_extra') {
        // Extra paid on debt comes off the debt first in payoff order
        // (expensive, then smallest), whatever step the Path is on.
        const target = [...debts]
          .filter((d) => Number(d.balance) > 0)
          .sort((a, b) => (Number(b.rate) >= HIGH_RATE) - (Number(a.rate) >= HIGH_RATE) || Number(a.balance) - Number(b.balance))[0]
        if (target) await db.payDownDebt(user.id, target.id, parseFloat(amount))
      }
      if (selected.group === 'savings') {
        // Putting money toward savings is what the daily check-in/streak tracks.
        // Paying down debt isn't progress toward a goal like a trip — only
        // money actually put aside counts there.
        // Only money put toward the goal itself; the emergency fund and
        // investments are their own piles, not progress on "Help my parents".
        if (topGoal && selected.key === 'goal') {
          const prevPct = goalPlan?.progressPct || 0
          const updatedGoal = await db.addToGoalSavings(user.id, topGoal.id, parseFloat(amount))
          const newPct = topGoal.target_amount > 0 ? Math.min(100, Math.round(((updatedGoal?.saved_amount || 0) / topGoal.target_amount) * 100)) : 0
          milestone = crossedMilestone(prevPct, newPct)
          if (milestone) setMilestoneHit({ pct: milestone, goalName: topGoal.name })
        }
        await db.checkInToday(user.id, context)
        if (selected.key !== 'debt_extra') setRoundUpNote(freedomNote(parseFloat(amount)))
      } else if (roundUp && topGoal && selected.group !== 'income' && !split) {
        // Round-up savings: spare change from Needs/Wants purchases nudges the goal forward too.
        const spent = parseFloat(amount)
        const upTo = Math.ceil(spent)
        const diff = Math.round((upTo - spent) * 100) / 100
        if (diff > 0.009) {
          const prevPct = goalPlan?.progressPct || 0
          await db.addTransaction(user.id, context, {
            amount: diff,
            date,
            comment: t('entry.roundUpComment'),
            group: 'savings',
            category_key: 'roundup',
            sub: null,
            // The spare change leaves the same account the purchase did —
            // without this the account balance silently drifts upward.
            account_id: accountId || null,
          })
          const updatedGoal = await db.addToGoalSavings(user.id, topGoal.id, diff)
          const newPct = topGoal.target_amount > 0 ? Math.min(100, Math.round(((updatedGoal?.saved_amount || 0) / topGoal.target_amount) * 100)) : 0
          const m = crossedMilestone(prevPct, newPct)
          if (m) setMilestoneHit({ pct: m, goalName: topGoal.name })
          setRoundUpNote(t('entry.roundUpNote', { amt: fmtMoney(diff, { decimals: true }), name: topGoal.name }))
        }
      }
      setSaved(true)
      finishSave(milestone ? 2200 : 900)
    } catch {
      // A dead button with no message is what made this impossible to diagnose.
      setSaveError(t('entry.saveError'))
    } finally {
      setSaving(false)
    }
  }

  const rate = saveRate(user)
  // "+N days of freedom": what money set aside buys in days of living costs —
  // praise for the action, never blame for spending.
  const moneyStats = useMemo(() => computeMoneyStats({ transactions: recentTransactions, settings }), [recentTransactions, settings])
  const freedomNote = (amt) => {
    const d = freedomDays(amt, moneyStats)
    return d ? t('entry.freedomNote', { days: d, word: daysWord(d, lang) }) : ''
  }
  const pathNow = useMemo(
    () => computePath({ transactions: recentTransactions, settings, debts, goals: topGoal ? [topGoal] : [] }).current,
    [recentTransactions, settings, debts, topGoal],
  )
  const payFirstAmount = Math.round((parseFloat(amount) || 0) * rate) / 100

  // The goal's monthly share, taken from this income automatically — the same
  // waterfall Home shows: base first, then pay-yourself-first, then the goal.
  // Only what this income newly covers, minus what already went to the goal
  // this month, so logging several incomes never double-counts.
  const goalAutoAmount = useMemo(() => {
    if (type !== 'income' || !topGoal || !goalPlan || !(parseFloat(amount) > 0)) return 0
    const now = new Date()
    const prefix = todayStr(now).slice(0, 7)
    const monthTx = recentTransactions.filter((tx) => String(tx.date).startsWith(prefix))
    const sum = (list) => list.reduce((acc, tx) => acc + Number(tx.amount || 0), 0)
    const incomeBefore = sum(monthTx.filter((tx) => tx.group === 'income'))
    const needsSpent = sum(monthTx.filter((tx) => tx.group === 'needs' && !tx.is_payment))
    const budget = Object.values(settings?.needs_budget || {}).reduce((acc, v) => acc + (Number(v) || 0), 0)
    const needs = Math.max(budget, needsSpent + upcomingBillsThisMonth(getReminders(user.id, context)))
    const incomeAfter = incomeBefore + parseFloat(amount)
    const wf = computeWaterfall({
      available: incomeAfter + Math.max(0, carryoverFromPreviousMonths(recentTransactions, now)),
      needs,
      pyfAmount: (incomeAfter * rate) / 100,
      goalPerMonth: Math.max(0, goalPlan.perMonth || 0),
    })
    const alreadyThisMonth = sum(monthTx.filter((tx) => tx.group === 'savings' && tx.category_key === 'goal'))
    return Math.max(0, Math.round((wf.goal.filled - alreadyThisMonth) * 100) / 100)
  }, [type, topGoal, goalPlan, amount, recentTransactions, settings, rate, user, context])

  // Money comes in TO an account and goes out FROM one.
  const accountTitle = type === 'expense' ? t('entry.accountLabelFrom') : t('entry.accountLabel')

  function renderNewCategoryInput(onSubmit, placeholder) {
    return (
      <div className="flex gap-1.5 mt-2">
        <input
          autoFocus
          value={newCatName}
          onChange={(e) => setNewCatName(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && onSubmit()}
          placeholder={placeholder}
          maxLength={40}
          className="flex-1 min-w-0 bg-surface border border-border rounded-lg px-3 py-2 text-[15px] outline-none focus:border-primary"
        />
        <Button type="button" className="!w-auto px-3 text-xs" onClick={onSubmit} disabled={!newCatName.trim()}>{t('entry.addCategoryBtn')}</Button>
        <button type="button" className="px-1.5 text-muted" onClick={() => { setNewCatFor(null); setNewSubFor(false); setNewCatName('') }} aria-label={t('common.cancel')}><X size={16} /></button>
      </div>
    )
  }

  function renderNewAccountForm() {
    return (
      <div className="bg-surface2 border border-primary/60 rounded-xl p-3 space-y-2">
        <Input
          label={t('entry.newAccountName')}
          value={newAccName}
          onChange={(e) => setNewAccName(e.target.value)}
          placeholder={t('entry.newAccountNamePlaceholder')}
        />
        <div className="flex gap-1.5">
          {['cash', 'debit', 'credit'].map((tp) => (
            <button
              key={tp}
              type="button"
              onClick={() => setNewAccType(tp)}
              className={`flex-1 py-2 rounded-lg text-xs font-semibold border ${newAccType === tp ? 'bg-primary/15 border-primary text-primary' : 'bg-surface border-border text-muted'}`}
            >
              {t(`accounts.type.${tp}`)}
            </button>
          ))}
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" type="button" className="!w-auto px-3.5" onClick={() => setCreatingAccountFor(null)}>{t('common.cancel')}</Button>
          <Button type="button" className="!w-auto px-3.5" onClick={submitCreateAccount} disabled={creatingAccount || !newAccName.trim()}>
            {creatingAccount ? t('common.saving') : t('entry.addAccount')}
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div className="screen-entry flex flex-col min-h-[100svh] max-w-app mx-auto w-full">
      <TourGuide userId={user?.id} context={context} screenKey="entry" steps={TOURS.entry} lang={lang} />
      <TopBar title={t('entry.title')} />
      <div className="flex-1 px-4 py-4 space-y-4">
        <div data-tour="entry-type" className="entry-type-tabs segmented-control grid grid-cols-3 gap-2">
          {[
            { key: 'income', label: t('entry.typeIncome') },
            { key: 'expense', label: t('entry.typeExpense') },
            { key: 'transfer', label: t('entry.typeTransfer') },
          ].map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => changeType(tab.key)}
              className={`text-sm font-semibold py-2.5 rounded-xl border transition-all ${
                type === tab.key ? 'entry-mode-active segment-active text-primary' : 'text-muted'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {type === 'expense' && (
          <Card className="!p-3.5 space-y-2.5 border-l-[3px] !border-l-primary bg-surface2/40">
            <p className="text-xs font-semibold text-muted uppercase tracking-wide flex items-center gap-1.5">
              <Wand2 size={13} className="text-primary" /> {t('entry.quickLabel')}
            </p>
            <div className="flex gap-2">
              <input
                value={quickText}
                onChange={(e) => setQuickText(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && runQuickParse()}
                placeholder={t('entry.quickPlaceholder')}
                className="flex-1 bg-surface border border-border rounded-lg px-3 py-2.5 text-[15px] outline-none focus:border-primary focus:ring-1 focus:ring-primary/40"
              />
              <Button variant="secondary" className="!w-auto px-3.5" onClick={runQuickParse} type="button">{t('entry.quickParse')}</Button>
            </div>
            {quickResult && (
              <p className="text-xs text-muted">
                {quickResult.amount ? t('entry.quickResultAmount', { amt: fmtMoney(quickResult.amount, { decimals: true }) }) : t('entry.quickResultNoAmount')}
                {quickResult.suggestion ? t('entry.quickResultCatFound') : t('entry.quickResultCatNotFound')}
              </p>
            )}
          </Card>
        )}

        <Card data-tour="entry-money" className="space-y-3">
          <Input label={t('entry.amount')} type="number" min="0" value={amount} onChange={(e) => changeAmount(e.target.value)} placeholder="0" />
          <Input label={t('entry.date')} type="date" value={date} onChange={(e) => { setDate(e.target.value); setDateTouched(true) }} />
          <Input
            label={t('entry.comment')}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder={t('entry.commentPlaceholder')}
            list="entry-comment-suggestions"
            autoComplete="off"
          />
          {recentComments.length > 0 && (
            <datalist id="entry-comment-suggestions">
              {recentComments.map((c) => <option key={c} value={c} />)}
            </datalist>
          )}
          {type === 'transfer' ? (
            <>
              <div className="block text-sm">
                <AccountPicker label={t('entry.fromAccount')} emptyLabel="—" accounts={accounts} value={fromAccountId} onChange={setFromAccountId} onCreate={() => startCreateAccount('from')} t={t} />
                <button type="button" onClick={() => startCreateAccount('from')} className="mt-1 text-xs text-primary font-medium">+ {t('entry.createAccount')}</button>
              </div>
              {creatingAccountFor === 'from' && renderNewAccountForm()}
              <div className="block text-sm">
                <AccountPicker label={t('entry.toAccount')} emptyLabel="—" accounts={accounts} value={toAccountId} onChange={setToAccountId} onCreate={() => startCreateAccount('to')} t={t} />
                <button type="button" onClick={() => startCreateAccount('to')} className="mt-1 text-xs text-primary font-medium">+ {t('entry.createAccount')}</button>
              </div>
              {creatingAccountFor === 'to' && renderNewAccountForm()}
              {fromAccountId && toAccountId && fromAccountId === toAccountId && (
                <p className="text-[11px] text-wants -mt-1">{t('entry.sameAccountError')}</p>
              )}
            </>
          ) : split ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-muted text-xs font-medium">{t('entry.splitTitle')}</span>
                <button type="button" onClick={stopSplit} className="text-xs text-primary font-medium">{t('entry.splitOff')}</button>
              </div>
              {split.map((row, i) => (
                <div key={i}>
                  <div className="flex items-end gap-2">
                    <div className="flex-1 min-w-0 text-sm">
                      <AccountPicker sheetTitle={accountTitle} emptyLabel="—" accounts={accounts} value={row.accountId} onChange={(id) => updateSplit(i, { accountId: id })} onCreate={() => startCreateAccount('split')} t={t} />
                    </div>
                    <input
                      type="number"
                      inputMode="decimal"
                      min="0"
                      value={row.amount}
                      onChange={(e) => updateSplit(i, { amount: e.target.value })}
                      placeholder="0"
                      className="w-28 min-h-[48px] bg-surface2 border border-border rounded-[14px] px-3 text-[15px] font-num outline-none focus:border-primary/70"
                    />
                    {split.length > 2 && (
                      <button type="button" onClick={() => removeSplitRow(i)} className="min-h-[48px] px-1.5 text-muted text-xs" aria-label={t('common.delete')}>✕</button>
                    )}
                  </div>
                </div>
              ))}
              {creatingAccountFor === 'split' && renderNewAccountForm()}
              <div className="flex items-center justify-between text-xs pt-0.5">
                <span className="flex gap-3">
                  <button type="button" onClick={addSplitRow} className="text-primary font-medium">+ {t('entry.splitAdd')}</button>
                  <button type="button" onClick={() => startCreateAccount('split')} className="text-primary font-medium">+ {t('entry.createAccount')}</button>
                </span>
                {total > 0 && (
                  <span className={`font-num ${Math.abs(splitLeft) < 0.005 ? 'text-savings' : 'text-wants'}`}>
                    {Math.abs(splitLeft) < 0.005
                      ? t('entry.splitDone')
                      : splitLeft > 0
                        ? t('entry.splitLeft', { amt: fmtMoney(splitLeft, { decimals: true }) })
                        : t('entry.splitOver', { amt: fmtMoney(-splitLeft, { decimals: true }) })}
                  </span>
                )}
              </div>
            </div>
          ) : (
            <div className="block text-sm">
              <AccountPicker label={accountTitle} emptyLabel={t('entry.accountNone')} accounts={accounts} value={accountId} onChange={setAccountId} onCreate={() => startCreateAccount('main')} t={t} />
              <div className="mt-1 flex items-center justify-between">
                <button type="button" onClick={() => startCreateAccount('main')} className="text-xs text-primary font-medium">+ {t('entry.createAccount')}</button>
                <button type="button" onClick={startSplit} className="text-xs text-primary font-medium">{t('entry.splitOn')}</button>
              </div>
            </div>
          )}
          {creatingAccountFor === 'main' && renderNewAccountForm()}
          {type === 'income' && !split && (
            <p className="text-[11px] text-muted -mt-1">{t('entry.incomeAccountHint')}</p>
          )}
          {type === 'income' && rate > 0 && (
            <label className="flex items-center justify-between gap-3 text-sm pt-1 cursor-pointer">
              <span className="text-muted">
                {t('entry.payFirst', { rate, amt: fmtMoney(payFirstAmount, { decimals: true }), dest: t(`path.step.${pathNow.key}`) })}
              </span>
              <input type="checkbox" checked={payFirst} onChange={(e) => setPayFirst(e.target.checked)} className="w-4 h-4 accent-primary shrink-0" />
            </label>
          )}
          {type === 'income' && goalAutoAmount > 0 && topGoal && (
            <label className="flex items-center justify-between gap-3 text-sm pt-1 cursor-pointer">
              <span className="text-muted">{t('entry.goalAuto', { amt: fmtMoney(goalAutoAmount, { decimals: true }), name: topGoal.name })}</span>
              <input type="checkbox" checked={goalAuto} onChange={(e) => setGoalAuto(e.target.checked)} className="w-4 h-4 accent-primary shrink-0" />
            </label>
          )}
          {type === 'expense' && (split ? split.some((row) => accounts.find((a) => a.id === row.accountId)?.type === 'credit') : accounts.find((a) => a.id === accountId)?.type === 'credit') && (
            <label className="flex items-center justify-between gap-3 text-sm pt-1 cursor-pointer">
              <span className="text-muted">{t('entry.cardRemind')}</span>
              <input type="checkbox" checked={cardRemind} onChange={(e) => setCardRemind(e.target.checked)} className="w-4 h-4 accent-primary shrink-0" />
            </label>
          )}
          {type === 'expense' && topGoal && !split && (
            <label className="flex items-center justify-between text-sm pt-1 cursor-pointer">
              <span className="text-muted">{t('entry.roundUpLabel', { name: topGoal.name })}</span>
              <input type="checkbox" checked={roundUp} onChange={(e) => setRoundUp(e.target.checked)} className="w-4 h-4 accent-primary" />
            </label>
          )}
        </Card>

        {type !== 'transfer' && (
        <Card data-tour="entry-category" className="space-y-3">
          <Input
            label={t('entry.category')}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setSelected(null)
              setPendingCat(null)
            }}
            placeholder={type === 'income' ? t('entry.categoryPlaceholderIncome') : t('entry.categoryPlaceholder')}
          />

          {selected && (
            <div className="bg-surface2 border border-primary rounded-xl p-3">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium">
                  {t(`group.${selected.group}`)} → {selected.label}{selected.subDisplay ? ` → ${selected.subDisplay}` : ''}
                </span>
                <button className="text-xs text-primary" onClick={() => { setSelected(null) }} type="button">{t('entry.change')}</button>
              </div>
              {selected.explanation && <p className="text-xs text-muted mt-1">🤖 {selected.explanation}</p>}
              <div className="flex items-center gap-4 mt-2">
                {!selected.sub && (
                  <button type="button" className="text-xs text-primary font-medium" onClick={() => addSubTo(selected.group, selected.key)}>+ {t('entry.addSub')}</button>
                )}
                {findCategory(selected.group, selected.key)?.custom && !selected.sub && (
                  <button type="button" className="text-xs text-muted" onClick={() => deleteCategory(selected.group, selected.key)}>{t('entry.deleteCategory')}</button>
                )}
              </div>
            </div>
          )}

          {pendingCat && (
            <div className="bg-surface2 border border-primary rounded-xl p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium">{pickLang(findCategory(pendingCat.group, pendingCat.key).label, lang)}</span>
                <button className="text-xs text-primary" onClick={() => { setPendingCat(null); setNewSubFor(false) }} type="button">{t('entry.change')}</button>
              </div>
              <p className="text-xs text-muted">{t('entry.pickSub')}</p>
              <div className="space-y-1.5">
                {findCategory(pendingCat.group, pendingCat.key).subs.map((s) => (
                  <div
                    key={s.key}
                    role="button"
                    tabIndex={0}
                    onClick={() => finalizeManual(pendingCat.group, pendingCat.key, s.key)}
                    onKeyDown={(e) => e.key === 'Enter' && finalizeManual(pendingCat.group, pendingCat.key, s.key)}
                    className="w-full text-left bg-surface border border-border rounded-lg p-2.5 hover:border-primary cursor-pointer flex items-center gap-1.5"
                  >
                    <span className="text-sm font-medium">{pickLang(s.label, lang)}</span>
                    {s.hint && <InfoTag>{pickLang(s.hint, lang)}</InfoTag>}
                    {s.custom && (
                      <button
                        type="button"
                        className="ml-auto text-muted p-0.5"
                        aria-label={t('common.delete')}
                        onClick={(e) => { e.stopPropagation(); deleteSub(pendingCat.group, pendingCat.key, s) }}
                      >
                        <X size={14} />
                      </button>
                    )}
                  </div>
                ))}
                {newSubFor
                  ? renderNewCategoryInput(createSub, t('entry.newSubPlaceholder'))
                  : (
                    <button type="button" onClick={() => { setNewSubFor(true); setNewCatName('') }} className="w-full text-left text-xs text-primary font-medium px-2.5 py-1.5">
                      + {t('entry.addSub')}
                    </button>
                  )}
                <button
                  type="button"
                  onClick={() => finalizeManual(pendingCat.group, pendingCat.key, null)}
                  className="w-full text-left text-xs text-muted px-2.5 py-1.5"
                >
                  {t('entry.noSub')}
                </button>
              </div>
            </div>
          )}

          {!pendingCat && (
            <div className="space-y-3 pt-1 border-t border-border/60">
              {visibleGroups.map(([group, cats]) => (
                <div key={group}>
                  <p className="text-xs text-muted mb-1.5 mt-2">{t(`group.${group}`)}</p>
                  <div className="flex flex-wrap gap-1.5">
                    {cats.map((c) => {
                      const id = `${group}:${c.key}`
                      const isSelected = selected && selected.group === group && selected.key === c.key
                      const isMatched = !matchedKeys || matchedKeys.has(id)
                      const dim = selected ? !isSelected : !isMatched
                      return (
                        <button
                          key={c.key}
                          type="button"
                          onClick={() => pickManualCategory(group, c.key)}
                          className={`text-xs px-2.5 py-1.5 rounded-lg border transition-all ${
                            isSelected
                              ? 'bg-primary/15 border-primary text-primary font-semibold'
                              : dim
                                ? 'bg-surface2/50 border-border/50 text-muted/60'
                                : 'bg-surface2 border-border'
                          }`}
                        >
                          {pickLang(c.label, lang)}
                        </button>
                      )
                    })}
                    {newCatFor !== group && (
                      <button
                        type="button"
                        onClick={() => { setNewCatFor(group); setNewSubFor(false); setNewCatName('') }}
                        className="text-xs px-2.5 py-1.5 rounded-lg border border-dashed border-primary/60 text-primary"
                      >
                        + {t('entry.ownCategory')}
                      </button>
                    )}
                  </div>
                  {newCatFor === group && renderNewCategoryInput(() => createCategory(group), t('entry.newCategoryPlaceholder'))}
                </div>
              ))}
            </div>
          )}
        </Card>
        )}

        {wantsImpactDays !== null && wantsImpactDays > 0 && (
          <Card className="bg-wants/10 border-wants/30">
            <p className="text-sm">
              {t('entry.wantsImpactPrefix')}<span className="font-semibold">{t('entry.wantsImpactBold', { days: wantsImpactDays })}</span>{t('entry.wantsImpactSuffix', { name: topGoal.name })}
            </p>
          </Card>
        )}

        {milestoneHit && (
          <Card className="bg-primary/10 border-primary/30 text-center">
            <p className="text-sm font-medium">{t('entry.milestoneToast', { name: milestoneHit.goalName, pct: milestoneHit.pct })}</p>
          </Card>
        )}

        {saved && (
          <Card className="bg-savings/10 border-savings/30 text-center">
            <p className="text-sm font-medium">
              {t('entry.saved')}{selected?.group === 'savings' ? t('entry.streakUpdated') : ''}
            </p>
            {roundUpNote && <p className="text-xs text-savings mt-1">{roundUpNote}</p>}
          </Card>
        )}
      </div>
      <div className="px-4 pb-4">
        {saveError && <p className="text-xs text-wants mb-2">{saveError}</p>}
        <Button
          onClick={handleSave}
          disabled={
            saving ||
            !amount ||
            (type === 'transfer' ? !fromAccountId || !toAccountId || fromAccountId === toAccountId : !selected || !splitReady)
          }
        >
          {saving
            ? t('entry.saving')
            : type === 'transfer'
              ? t('entry.saveBtnTransfer')
              : type === 'income'
                ? t('entry.saveBtnIncome')
                : t('entry.saveBtnExpense')}
        </Button>
      </div>
    </div>
  )
}
