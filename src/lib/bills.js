// Monthly payments that come back on the same day: rent on the 7th, the car
// on the 12th. Shared by the screens and the server push (api/push/tick.js),
// so "3 days left" means the same thing everywhere.

const pad = (n) => String(n).padStart(2, '0')

function ymd(y, m, d) {
  return `${y}-${pad(m)}-${pad(d)}`
}

// The day in a given month, pulled back to the last day when the month is
// shorter (a "31st" bill is due on Feb 28).
function dueInMonth(y, m, day) {
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate()
  return ymd(y, m, Math.min(day, last))
}

// "YYYY-MM-DD" of the next due date on or after `today` ("YYYY-MM-DD").
export function nextDueDate(day, today) {
  const [y, m] = today.split('-').map(Number)
  const thisMonth = dueInMonth(y, m, day)
  if (thisMonth >= today) return thisMonth
  return m === 12 ? dueInMonth(y + 1, 1, day) : dueInMonth(y, m + 1, day)
}

export function daysBetween(from, to) {
  const a = Date.UTC(...from.split('-').map((v, i) => (i === 1 ? Number(v) - 1 : Number(v))))
  const b = Date.UTC(...to.split('-').map((v, i) => (i === 1 ? Number(v) - 1 : Number(v))))
  return Math.round((b - a) / 86400000)
}

// Paid already for the cycle that ends on `due` ("YYYY-MM" stored on the bill).
export function isPaidFor(bill, due) {
  return Boolean(bill?.paid_for) && bill.paid_for === due.slice(0, 7)
}

// The bill's current cycle: when it's due, how many days are left, and
// whether it's already been paid. If this month's is paid, the next one.
export function billStatus(bill, today) {
  const [ty, tm] = today.split('-').map(Number)
  const thisMonthDue = dueInMonth(ty, tm, Number(bill.day))
  // Missed this month and not marked paid: stays on screen as overdue for a
  // while instead of quietly jumping to next month.
  const addedAfter = bill.created_at && String(bill.created_at).slice(0, 10) > thisMonthDue
  if (!addedAfter && thisMonthDue < today && !isPaidFor(bill, thisMonthDue) && daysBetween(thisMonthDue, today) <= 10) {
    return { due: thisMonthDue, daysLeft: daysBetween(today, thisMonthDue), paid: false }
  }
  let due = nextDueDate(Number(bill.day), today)
  // A bill paid ahead for this month moves on to next month's date.
  if (isPaidFor(bill, due)) {
    const [y, m] = due.split('-').map(Number)
    due = m === 12 ? dueInMonth(y + 1, 1, Number(bill.day)) : dueInMonth(y, m + 1, Number(bill.day))
  }
  return { due, daysLeft: daysBetween(today, due), paid: false }
}

export const LEAD_OPTIONS = [7, 3, 1, 0]

export function todayLocal(date = new Date()) {
  return ymd(date.getFullYear(), date.getMonth() + 1, date.getDate())
}
