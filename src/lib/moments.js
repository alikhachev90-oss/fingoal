import { tr } from './tr'
import { toDate } from './dates'
import { HIGH_RATE } from './path'
import { fmtMoney, fromUsd, getCurrency } from './money'

// Just-in-time lessons. Long courses fade within ~20 months (Fernandes,
// Lynch & Netemeyer 2014); a short lesson at the moment of the decision is
// what works (Kaiser & Menkhoff 2017). Each moment: one minute, one rule,
// one action — and it appears only when the situation it's about happens.

const T = (ru, en) => ({ ru, en })

export const MOMENTS = [
  {
    key: 'first_income',
    when: ({ transactions }) => transactions.some((t) => t.group === 'income'),
    title: T('Первый доход — первым делом себе', 'First income — pay yourself first'),
    body: T(
      'Богатые не откладывают «что осталось» — они откладывают сразу, а живут на остаток. Это главный переход с формулы «получил → потратил» на «получил → отложил → потратил». Автоматическое отложение работает намного лучше силы воли.',
      'The wealthy don’t save “what’s left” — they save first and live on the rest. That’s the jump from “earn → spend” to “earn → save → spend”. Automatic saving works far better than willpower.',
    ),
    rule: T('Каждый доход: сначала процент себе, потом всё остальное.', 'Every income: your share first, everything else after.'),
    action: T('При следующем доходе оставь галочку «Сначала себе» включённой', 'Keep “Pay yourself first” on with your next income'),
    to: '/entry',
  },
  {
    key: 'first_save',
    when: ({ transactions }) => transactions.some((t) => t.group === 'savings'),
    title: T('Первые отложенные деньги', 'Your first money set aside'),
    body: T(
      'Даже небольшая подушка сильнее всего снижает стресс и спасает от долгов, когда случается непредвиденное. Сумма не важна — важна привычка.',
      'Even a small cushion cuts stress the most and keeps you out of debt when something unexpected happens. The amount matters less than the habit.',
    ),
    rule: T('Подушка — это не трата и не инвестиция. Её не трогают.', 'A cushion is neither spending nor investing. You leave it alone.'),
    action: T('Следующая цель — {starter} в подушке', 'Next target: {starter} in your cushion'),
    to: '/dashboard',
  },
  {
    key: 'costly_debt',
    when: ({ debts }) => debts.some((d) => Number(d.balance) > 0 && Number(d.rate) >= HIGH_RATE),
    title: T('Дорогой долг съедает будущее', 'Costly debt eats your future'),
    body: T(
      'Долг под высокий процент — это «пассивный доход» наоборот: деньги работают против тебя. Люди, которые гасят сначала самый маленький долг, чаще доводят дело до конца — каждая закрытая карта даёт силы.',
      'High-interest debt is passive income in reverse: money working against you. People who clear the smallest debt first are more likely to finish — every closed card adds momentum.',
    ),
    rule: T('Платишь минимум везде, а всё лишнее — в самый маленький долг.', 'Pay the minimum everywhere, put every extra into the smallest debt.'),
    action: T('Открой «Долги» и посмотри, какой закрыть первым', 'Open Debts and see which one to clear first'),
    to: '/debts',
  },
  {
    key: 'first_invest',
    when: ({ transactions }) => transactions.some((t) => t.group === 'savings' && t.category_key === 'investments'),
    title: T('Деньги начали работать', 'Your money started working'),
    body: T(
      'Это переход на формулу «получил → отложил → приумножил». Проверенный путь большинства — регулярно, долго и широко: недорогие индексные фонды, без попыток угадать рынок. Время в рынке важнее идеального момента.',
      'This is the move to “earn → save → grow”. The proven path for most people is regular, long and broad: low-cost index funds, no market timing. Time in the market beats the perfect moment.',
    ),
    rule: T('Вкладывай регулярно и не продавай в панике.', 'Invest regularly and don’t sell in a panic.'),
    action: T('Сделай вложения ежемесячными — как «Сначала себе»', 'Make investing monthly — like Pay yourself first'),
    to: '/dashboard',
  },
  {
    key: 'first_passive',
    when: ({ transactions }) => transactions.some((t) => t.group === 'income' && t.category_key === 'passive'),
    title: T('Первый пассивный доход', 'Your first passive income'),
    body: T(
      'Деньги принесли деньги — без твоего времени. Это и есть цель всей лестницы. Когда пассивный доход покроет расходы, работа станет выбором, а не необходимостью.',
      'Money made money — without your time. That’s the point of the whole ladder. When passive income covers your spending, work becomes a choice, not a must.',
    ),
    rule: T('Пассивный доход реинвестируй, пока он не покрывает расходы.', 'Reinvest passive income until it covers your spending.'),
    action: T('Отложи этот доход обратно в «Инвестиции»', 'Put this income back into Investments'),
    to: '/entry',
  },
]

const seenKey = (userId, context) => `fg_moments_${userId}_${context}`

export function seenMoments(userId, context) {
  try { return new Set(JSON.parse(localStorage.getItem(seenKey(userId, context)) || '[]')) } catch { return new Set() }
}

export function markMomentSeen(userId, context, key) {
  const seen = seenMoments(userId, context)
  seen.add(key)
  try { localStorage.setItem(seenKey(userId, context), JSON.stringify([...seen])) } catch { /* ignore */ }
}

// The one moment to show now: the first that applies and hasn't been read.
export function currentMoment({ userId, context, transactions = [], debts = [] }) {
  const seen = seenMoments(userId, context)
  return MOMENTS.find((m) => !seen.has(m.key) && m.when({ transactions, debts })) || null
}

const fill = (s) => s.replace(/\{starter\}/g, () => fmtMoney(fromUsd(500, getCurrency())))

export const momentText = (m, lang) => ({
  title: tr(lang, m.title),
  body: tr(lang, m.body),
  rule: tr(lang, m.rule),
  action: fill(tr(lang, m.action)),
})

// ---------------------------------------------------------- weekly check-in
// One short look back a week: what you did, and the one next step. Weekly,
// not daily — budgeting apps lose people to daily logging chores.

const DAY = 86400000

export function weekKey(d = new Date()) {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()))
  const day = t.getUTCDay() || 7
  t.setUTCDate(t.getUTCDate() + 4 - day)
  const y = t.getUTCFullYear()
  const w = Math.ceil(((t - Date.UTC(y, 0, 1)) / DAY + 1) / 7)
  return `${y}-W${w}`
}

export function weekSummary(transactions = [], today = new Date()) {
  const from = today.getTime() - 7 * DAY
  const week = transactions.filter((t) => toDate(t.date).getTime() >= from)
  const saved = week.filter((t) => t.group === 'savings').reduce((s, t) => s + Number(t.amount || 0), 0)
  const savesCount = week.filter((t) => t.group === 'savings').length
  const income = week.filter((t) => t.group === 'income').reduce((s, t) => s + Number(t.amount || 0), 0)
  return { saved, savesCount, income, active: week.length > 0 }
}

const weekSeenKey = (userId, context) => `fg_week_${userId}_${context}`

// Shown from Friday to Monday, once per week, if anything happened.
export function weekDue(userId, context, transactions, today = new Date()) {
  const dow = today.getDay()
  if (![5, 6, 0, 1].includes(dow)) return false
  let seen = ''
  try { seen = localStorage.getItem(weekSeenKey(userId, context)) || '' } catch { /* ignore */ }
  return seen !== weekKey(today) && weekSummary(transactions, today).active
}

export function markWeekSeen(userId, context, today = new Date()) {
  try { localStorage.setItem(weekSeenKey(userId, context), weekKey(today)) } catch { /* ignore */ }
}
