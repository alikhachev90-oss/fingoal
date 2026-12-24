import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronDown, Check, Sparkles, Lightbulb, X, CalendarCheck, ArrowRight } from 'lucide-react'
import { Card, ProgressBar } from './UI'
import { useApp } from '../context/AppContext'
import { computeFormula, freedomDays, noteLevel } from '../lib/formula'
import { currentMoment, markMomentSeen, momentText, weekDue, weekSummary, markWeekSeen } from '../lib/moments'
import { fmtMoney } from '../lib/money'
import { tr } from '../lib/tr'
import { daysWord } from '../i18n/strings'

const T = (ru, en) => ({ ru, en })

// The chain each rung reads as — the whole idea of the app in one line.
const CHAINS = {
  1: [T('Получил', 'Earn'), T('Потратил', 'Spend')],
  2: [T('Получил', 'Earn'), T('Потратил', 'Spend'), T('Отложил остаток', 'Save the rest')],
  3: [T('Получил', 'Earn'), T('Отложил', 'Save'), T('Потратил', 'Spend')],
  4: [T('Получил', 'Earn'), T('Отложил', 'Save'), T('Приумножил', 'Grow'), T('Потратил', 'Spend')],
  5: [T('Активы', 'Assets'), T('Пассивный доход', 'Passive income'), T('Жизнь', 'Life')],
}

const NAMES = {
  1: T('Старт', 'Start'),
  2: T('Копилка', 'Saver'),
  3: T('Хозяин денег', 'Money owner'),
  4: T('Инвестор', 'Investor'),
  5: T('Свобода', 'Freedom'),
}

const WHY = {
  1: T('Деньги приходят и уходят. С этого начинают почти все — важно лишь сделать первый шаг.', 'Money comes and goes. Almost everyone starts here — what matters is the first step.'),
  2: T('Ты уже откладываешь — то, что остаётся. Следующий шаг: откладывать первым, до трат.', 'You already save — whatever is left. Next: save first, before spending.'),
  3: T('Ты платишь себе первым. Так делают люди, которые становятся богатыми.', 'You pay yourself first. That’s what people who become wealthy do.'),
  4: T('Твои деньги работают. Каждый вложенный рубль приближает свободу.', 'Your money works. Every invested dollar brings freedom closer.'),
  5: T('Капитал платит за жизнь. Работа — твой выбор.', 'Your capital pays for life. Work is your choice.'),
}

const CHECKS = {
  firstSave: T('Отложить первые деньги — любую сумму', 'Set aside your first money — any amount'),
  paySelf: T('Откладывать сразу с дохода («Сначала себе»)', 'Save straight from income (“Pay yourself first”)'),
  cushion1: T('Подушка на 1 месяц обязательных трат', 'A cushion of 1 month of essentials'),
  noDebt: T('Нет дорогих долгов', 'No costly debt'),
  cushion3: T('Подушка на 3 месяца', 'A 3-month cushion'),
  invest15: T('15 % дохода — в инвестиции', '15% of income invested'),
  freedom100: T('Пассивный доход покрывает расходы', 'Passive income covers spending'),
}

export default function FormulaCard({ transactions = [], settings, debts = [], goals = [] }) {
  const { user, context, lang } = useApp()
  const L = (x) => tr(lang, x)
  // Folded to one line by default; stays the way it was left.
  const [open, setOpenRaw] = useState(() => { try { return localStorage.getItem('fold_formula') === '1' } catch { return false } })
  const setOpen = (fn) => setOpenRaw((o) => {
    const v = typeof fn === 'function' ? fn(o) : fn
    try { localStorage.setItem('fold_formula', v ? '1' : '0') } catch { /* private mode */ }
    return v
  })
  const [, bump] = useState(0)
  const f = useMemo(() => computeFormula({ transactions, settings, debts, goals }), [transactions, settings, debts, goals])
  const s = f.stats
  const [rose, setRose] = useState(false)

  useEffect(() => {
    if (!user?.id) return
    if (noteLevel(user.id, context, f.level).rose) setRose(true)
  }, [user?.id, context, f.level])

  const moment = user?.id ? currentMoment({ userId: user.id, context, transactions, debts }) : null
  const mt = moment && momentText(moment, lang)
  const showWeek = user?.id && weekDue(user.id, context, transactions)
  const week = showWeek ? weekSummary(transactions) : null

  const ru = lang === 'ru'
  const nextStep = f.next.find((c) => !c.done)
  const days = (n) => `${n} ${daysWord(n, lang)}`

  return (
    <div className="space-y-3">
      {rose && (
        <Card className="!p-4 bg-primary/10 border-primary/30 text-center">
          <Sparkles size={22} className="mx-auto text-primary" />
          <p className="font-semibold mt-1">{ru ? `Новая ступень: ${L(NAMES[f.level])}!` : `New level: ${L(NAMES[f.level])}!`}</p>
          <p className="text-xs text-muted mt-1">{L(WHY[f.level])}</p>
          <button type="button" onClick={() => setRose(false)} className="text-xs text-primary font-medium mt-2">{ru ? 'Отлично' : 'Great'}</button>
        </Card>
      )}

      <Card className="!p-4 space-y-3" data-tour="dash-formula">
        <button type="button" className="w-full text-left" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-semibold tracking-[.08em] uppercase text-muted">
              {ru ? `Формула денег · ступень ${f.level} из 5` : `Money formula · level ${f.level} of 5`}
            </p>
            <ChevronDown size={16} className={`text-muted transition-transform ${open ? 'rotate-180' : ''}`} />
          </div>
          <p className="text-[17px] font-semibold mt-1">{L(NAMES[f.level])}</p>
          {!open && nextStep && (
            <p className="text-xs text-muted mt-1">
              {ru ? 'Следующий шаг: ' : 'Next step: '}<span className="text-text">{L(CHECKS[nextStep.key])}</span>
              {(mt || week) && <span className="ml-2 inline-block w-2 h-2 rounded-full bg-primary align-middle" />}
            </p>
          )}
          {open && <div className="flex flex-wrap items-center gap-1 mt-2">
            {CHAINS[f.level].map((c, i) => (
              <span key={i} className="flex items-center gap-1">
                {i > 0 && <ArrowRight size={12} className="text-muted" />}
                <span className="text-xs px-2 py-1 rounded-lg bg-surface2">{L(c)}</span>
              </span>
            ))}
          </div>}
        </button>

        {open && <>
        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-xl bg-surface2 py-2 px-1">
            <p className="font-num font-semibold">{s.saveRate}%</p>
            <p className="text-[10px] text-muted leading-tight">{ru ? 'себе с дохода за 30 дн.' : 'of income saved, 30 d'}</p>
          </div>
          <div className="rounded-xl bg-surface2 py-2 px-1">
            <p className="font-num font-semibold">{s.freedomMonths}</p>
            <p className="text-[10px] text-muted leading-tight">{ru ? 'мес. запаса свободы' : 'months of runway'}</p>
          </div>
          <div className="rounded-xl bg-surface2 py-2 px-1">
            <p className="font-num font-semibold">{s.freedomPct}%</p>
            <p className="text-[10px] text-muted leading-tight">{ru ? 'индекс свободы' : 'freedom index'}</p>
          </div>
        </div>
        {s.expenses > 0 && (
          <div className="space-y-1.5">
            <ProgressBar pct={Math.min(100, (s.capital / s.expenses) * 100)} />
            <p className="text-[11px] text-muted leading-snug">
              {s.capital >= s.expenses
                ? (ru ? `Месяц жизни уже отложен. Дальше — подушка на 3 месяца: ещё ${fmtMoney(Math.max(0, s.expenses * 3 - s.capital))}.` : `One month of living is set aside. Next: a 3-month cushion — ${fmtMoney(Math.max(0, s.expenses * 3 - s.capital))} to go.`)
                : (ru ? `Ближняя цель — месяц жизни в запасе (${fmtMoney(s.expenses)}). Осталось ${fmtMoney(s.expenses - s.capital)}.` : `Nearest goal — one month of living set aside (${fmtMoney(s.expenses)}). ${fmtMoney(s.expenses - s.capital)} to go.`)}
            </p>
          </div>
        )}

        {f.next.length > 0 && (
          <div className="space-y-1.5">
            <p className="text-xs font-medium">{ru ? `До ступени ${f.level + 1}:` : `To reach level ${f.level + 1}:`}</p>
            {f.next.map((c) => (
              <p key={c.key} className={`flex items-center gap-2 text-xs ${c.done ? 'text-muted line-through' : ''}`}>
                <span className={`w-4 h-4 rounded-full flex items-center justify-center shrink-0 ${c.done ? 'bg-savings/20 text-savings' : 'border border-border'}`}>
                  {c.done && <Check size={10} />}
                </span>
                {L(CHECKS[c.key])}
              </p>
            ))}
          </div>
        )}

        {(
          <div className="space-y-2 pt-2 border-t border-border/60">
            {[1, 2, 3, 4, 5].map((lv) => (
              <div key={lv} className={`text-sm ${lv === f.level ? '' : 'text-muted'}`}>
                <p className={lv === f.level ? 'font-semibold' : ''}>{lv}. {L(NAMES[lv])} — {CHAINS[lv].map(L).join(' → ')}</p>
                <p className="text-[11px] leading-snug opacity-80">{L(WHY[lv])}</p>
              </div>
            ))}
            <p className="text-[11px] text-muted leading-relaxed">
              {ru
                ? 'Ступень считается по твоим данным. Опуститься можно — это нормально, приложение просто покажет следующий шаг.'
                : 'Your level is read from your data. Slipping back is normal — the app just shows the next step.'}
            </p>
          </div>
        )}
        </>}
      </Card>

      {open && week && (
        <Card className="!p-4 space-y-1.5">
          <div className="flex items-center justify-between">
            <p className="flex items-center gap-2 text-sm font-semibold"><CalendarCheck size={16} className="text-primary" />{ru ? 'Итоги недели' : 'Your week'}</p>
            <button type="button" aria-label="close" onClick={() => { markWeekSeen(user.id, context); bump((n) => n + 1) }} className="text-muted"><X size={16} /></button>
          </div>
          {week.saved > 0 ? (
            <p className="text-sm">
              {ru
                ? `Ты отложил ${fmtMoney(week.saved)} (${week.savesCount} раз) — это +${days(freedomDays(week.saved, s))} свободы. Так и строится капитал.`
                : `You set aside ${fmtMoney(week.saved)} (${week.savesCount}×) — that’s +${freedomDays(week.saved, s)} days of freedom. This is how capital is built.`}
            </p>
          ) : (
            <p className="text-sm">{ru ? 'На этой неделе без отложений — бывает. Один маленький шаг на следующей неделе уже сдвинет формулу.' : 'No saving this week — it happens. One small step next week already moves the formula.'}</p>
          )}
          <p className="text-xs text-muted">
            {ru ? 'Следующий шаг: ' : 'Next step: '}
            <span className="text-text">{f.next.find((c) => !c.done) ? L(CHECKS[f.next.find((c) => !c.done).key]) : L(WHY[f.level])}</span>
          </p>
        </Card>
      )}

      {open && mt && (
        <Card className="!p-4 space-y-2 border-primary/30">
          <div className="flex items-start justify-between gap-2">
            <p className="flex items-center gap-2 text-sm font-semibold"><Lightbulb size={16} className="text-primary shrink-0" />{mt.title}</p>
            <button type="button" aria-label="close" onClick={() => { markMomentSeen(user.id, context, moment.key); bump((n) => n + 1) }} className="text-muted"><X size={16} /></button>
          </div>
          <p className="text-[13px] leading-relaxed">{mt.body}</p>
          <p className="text-xs"><span className="font-semibold">{ru ? 'Правило: ' : 'Rule: '}</span>{mt.rule}</p>
          <Link
            to={moment.to}
            onClick={() => markMomentSeen(user.id, context, moment.key)}
            className="flex items-center gap-1 text-xs text-primary font-medium"
          >
            {mt.action} <ArrowRight size={12} />
          </Link>
        </Card>
      )}
    </div>
  )
}
