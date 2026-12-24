import { toDate } from './dates'
import { computePath } from './path'

// "Формула денег" — the story the Path tells, in five rungs (docs/PHILOSOPHY.md):
//
//   1. Получил → Потратил                          nothing set aside
//   2. Получил → Потратил → Отложил остаток         some savings, not a habit yet
//   3. Получил → Отложил → Потратил                 pays self first, 1-month cushion, no costly debt
//   4. Получил → Отложил → Приумножил → Потратил    3-month cushion, 15% of income invested
//   5. Активы → Пассивный доход → Жизнь             passive income covers spending
//
// The rung is read from data, never ticked by hand. Numbers are shown as
// progress, never as blame (shame drives people away from their money).

const DAY = 86400000
const SAVE_KEYS = new Set(['emergency', 'investments', 'goal', 'roundup'])
// Safe withdrawal rule (Bengen 1994 / Trinity study): 4% a year of capital.
export const SAFE_RATE = 0.04

const sum = (list) => list.reduce((s, t) => s + Number(t.amount || 0), 0)
const since = (list, days, today) => {
  const from = today.getTime() - days * DAY
  return list.filter((t) => toDate(t.date).getTime() >= from)
}

// Average monthly living costs (needs + wants) over the last 90 days — or
// over the time there is data for, if that's shorter (but at least a month).
export function monthlyExpenses(transactions, settings, today = new Date()) {
  const spent = sum(since(transactions, 90, today).filter((t) => (t.group === 'needs' || t.group === 'wants') && !t.is_payment))
  const first = transactions.reduce((m, t) => Math.min(m, toDate(t.date).getTime()), today.getTime())
  const months = Math.min(3, Math.max(1, (today.getTime() - first) / DAY / 30))
  if (spent > 0) return spent / months
  const budget = Object.values(settings?.needs_budget || {}).reduce((s, v) => s + (Number(v) || 0), 0)
  return budget > 0 ? budget : 0
}

export function computeMoneyStats({ transactions = [], settings }, today = new Date()) {
  const recent = since(transactions, 30, today)
  const income30 = sum(recent.filter((t) => t.group === 'income'))
  const saved30 = sum(recent.filter((t) => t.group === 'savings'))
  const capital = sum(transactions.filter((t) => t.group === 'savings' && SAVE_KEYS.has(t.category_key)))
  const invested = sum(transactions.filter((t) => t.group === 'savings' && t.category_key === 'investments'))
  const passive90 = sum(since(transactions, 90, today).filter((t) => t.group === 'income' && t.category_key === 'passive'))
  const expenses = monthlyExpenses(transactions, settings, today)
  // Passive income a month: what actually came in, or — until it does — what
  // the money already set aside could pay at the safe rate.
  const passiveReal = passive90 / 3
  const passiveCould = (capital * SAFE_RATE) / 12
  const passive = Math.max(passiveReal, passiveCould)
  return {
    income30,
    saved30,
    saveRate: income30 > 0 ? Math.round((saved30 / income30) * 100) : 0,
    capital,
    invested,
    expenses,
    passive,
    passiveIsReal: passiveReal >= passiveCould && passiveReal > 0,
    freedomPct: expenses > 0 ? Math.min(100, Math.round((passive / expenses) * 1000) / 10) : 0,
    freedomMonths: expenses > 0 ? Math.round((capital / expenses) * 10) / 10 : 0,
    // The capital that would cover living costs for good (25 × a year of spending).
    freedomNumber: Math.round(expenses * 12 / SAFE_RATE),
    perDay: expenses > 0 ? expenses / 30 : 0,
  }
}

// Days of living costs an amount buys — "+N дней свободы".
export function freedomDays(amount, stats) {
  if (!stats?.perDay || !(amount > 0)) return 0
  return Math.max(1, Math.round(amount / stats.perDay))
}

export function computeFormula(data, today = new Date()) {
  const stats = computeMoneyStats(data, today)
  const path = computePath(data, today)
  const done = Object.fromEntries(path.steps.map((s) => [s.key, s.done]))
  const anySaved = stats.capital > 0 || stats.saved30 > 0
  const paysSelfFirst = (data.transactions || []).some((t) => t.group === 'savings' && toDate(t.date).getTime() >= today.getTime() - 45 * DAY)

  let level = 1
  if (anySaved) level = 2
  if (level === 2 && paysSelfFirst && done.month && done.debt) level = 3
  if (level === 3 && done.threeMonths && done.invest) level = 4
  if (level === 4 && stats.passiveIsReal && stats.freedomPct >= 100) level = 5

  // What it takes to reach the next rung, as a short list of checks.
  const next = {
    1: [{ key: 'firstSave', done: anySaved }],
    2: [
      { key: 'paySelf', done: paysSelfFirst },
      { key: 'cushion1', done: !!done.month },
      { key: 'noDebt', done: !!done.debt },
    ],
    3: [
      { key: 'cushion3', done: !!done.threeMonths },
      { key: 'invest15', done: !!done.invest },
    ],
    4: [{ key: 'freedom100', done: stats.passiveIsReal && stats.freedomPct >= 100 }],
    5: [],
  }[level]

  return { level, stats, path, next }
}

// Remember the highest rung seen, so a rise is celebrated once and a dip
// back down is never announced.
export function noteLevel(userId, context, level) {
  const key = `fg_formula_${userId}_${context}`
  let best = 0
  try { best = Number(localStorage.getItem(key)) || 0 } catch { /* private mode */ }
  if (level > best) {
    try { localStorage.setItem(key, String(level)) } catch { /* ignore */ }
    return { rose: best > 0, best: level }
  }
  return { rose: false, best }
}
