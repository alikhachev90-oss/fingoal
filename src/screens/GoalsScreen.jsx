import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { getPayFrom } from '../lib/payFrom'
import TopBar from '../components/TopBar'
import { Button, Input, Card, Pill, IconCircle } from '../components/UI'
import BatteryProgress from '../components/BatteryProgress'
import GoalReminderButton from '../components/GoalReminderButton'
import { GoalPhoto, VisionPush } from '../components/GoalVision'
import { goalImage, removeGoalImage, clearVision } from '../lib/goalVision'
import { clearGoalReminder } from '../lib/goalReminders'
import { syncServerReminders } from '../lib/serverReminders'
import TourGuide from '../components/TourGuide'
import InfoTag from '../components/InfoTag'
import ConfirmDialog from '../components/ConfirmDialog'
import { useApp } from '../context/AppContext'
import * as db from '../lib/db'
import { computeGoalPlan, MILESTONES, crossedMilestone, deriveMonthlyIncome } from '../lib/finance'
import { TOURS } from '../lib/tours'
import { GOAL_TIPS } from '../lib/goalGuide'
import { Lightbulb, ShieldCheck, CreditCard, Home, TrendingUp, Flag, Trophy, ChevronDown } from 'lucide-react'
import { toDate, todayStr } from '../lib/dates'
import { useDataVersion } from '../lib/useDataVersion'
import { fmtMoney } from '../lib/money'

function fmt(n) {
  return fmtMoney(n)
}

function pickLang(obj, lang) {
  return obj?.[lang] || obj?.en || obj?.ru || ''
}

const emptyForm = { name: '', targetAmount: '', deadline: '', why: '' }
const GOAL_PRESETS = [
  { key: 'emergency', icon: ShieldCheck, iconClass: 'bg-primary/10 text-primary', name: { ru: 'Подушка безопасности', en: 'Emergency fund', es: "Fondo de emergencia", fr: "Fonds d’urgence" }, amount: 5000, months: 6 },
  { key: 'debt', icon: CreditCard, iconClass: 'bg-needs/10 text-needs', name: { ru: 'Закрыть дорогой долг', en: 'Pay off high-interest debt', es: "Pagar deudas de alto interés", fr: "Rembourser une dette à taux élevé" }, amount: 3000, months: 6 },
  { key: 'purchase', icon: Home, iconClass: 'bg-primary/10 text-primary', name: { ru: 'Большая покупка', en: 'Major purchase', es: "Gran compra", fr: "Achat important" }, amount: 10000, months: 12 },
  { key: 'invest', icon: TrendingUp, iconClass: 'bg-savings/10 text-savings', name: { ru: 'Инвестиционный капитал', en: 'Investment capital', es: "Capital de inversión", fr: "Capital d’investissement" }, amount: 10000, months: 12 },
]

function futureDate(months) {
  const d = new Date()
  d.setMonth(d.getMonth() + months)
  return todayStr(d)
}


export default function GoalsScreen() {
  const { user, setUser, context, t, lang } = useApp()
  // Which goals are unfolded; remembered on this device.
  const [openGoals, setOpenGoals] = useState(() => {
    try { return new Set(JSON.parse(localStorage.getItem('goals_open') || '[]')) } catch { return new Set() }
  })
  function toggleGoal(id) {
    setOpenGoals((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      try { localStorage.setItem('goals_open', JSON.stringify([...next])) } catch { /* private mode */ }
      return next
    })
  }
  // Reload when something is logged on another tab (they stay mounted).
  const dataVersion = useDataVersion()
  const [settings, setSettings] = useState(null)
  const [goals, setGoals] = useState([])
  const [transactions, setTransactions] = useState([])
  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState(emptyForm)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState('')
  const [milestoneHit, setMilestoneHit] = useState(null)
  const [tourActive, setTourActive] = useState(false)
  const [guideOpen, setGuideOpen] = useState(false)
  const [searchParams, setSearchParams] = useSearchParams()
  const [suggestedAmount, setSuggestedAmount] = useState('')
  const [contributionBusy, setContributionBusy] = useState(false)
  const contributionLock = useRef(false)
  const [contributionMessage, setContributionMessage] = useState('')
  // Inline amount entry — window.prompt silently returns null in installed PWAs.
  const [contributingGoalId, setContributingGoalId] = useState(null)
  const [contributionAmount, setContributionAmount] = useState('')
  const [deletingGoal, setDeletingGoal] = useState(null)
  const [editingGoalId, setEditingGoalId] = useState(null)
  const [completedGoals, setCompletedGoals] = useState([])
  const [completingGoal, setCompletingGoal] = useState(null)
  const [showAchieved, setShowAchieved] = useState(false)
  const [celebrate, setCelebrate] = useState('')
  const suggestedGoalId = searchParams.get('goal')

  useEffect(() => {
    if (!user) return
    db.getSettings(user.id, context).then(setSettings).catch(() => setSettings(null))
    // Needed to derive real monthly income for the goal plan.
    db.listTransactions(user.id, context).then(setTransactions).catch(() => setTransactions([]))
    refresh()
  }, [user, context, dataVersion])

  useEffect(() => {
    if (suggestedGoalId) setSuggestedAmount(searchParams.get('amount') || '')
  }, [suggestedGoalId, searchParams])

  function refresh() {
    db.listGoals(user.id, context, { includeCompleted: true }).then((all) => {
      setGoals(all.filter((g) => !g.completed_at))
      setCompletedGoals(all.filter((g) => g.completed_at).sort((a, b) => String(b.completed_at).localeCompare(String(a.completed_at))))
    }).catch(() => {})
  }

  // Done is done, however the money got there — saved bit by bit or earned
  // and spent the same day. Its reminders stop; it moves to the achieved list.
  async function completeGoal(goal) {
    setCompletingGoal(null)
    try {
      await db.setGoalCompleted(user.id, goal.id, true)
      clearGoalReminder(user.id, context, goal.id)
      clearVision(user.id, goal.id)
      syncServerReminders(user)
      setCelebrate(t('goals.completedToast', { name: goal.name }))
      setTimeout(() => setCelebrate(''), 5000)
    } catch {
      setSaveError(t('goals.saveError'))
    }
    refresh()
  }

  async function reopenGoal(goal) {
    await db.setGoalCompleted(user.id, goal.id, false).catch(() => setSaveError(t('goals.saveError')))
    refresh()
  }

  const monthlyNeedsBudget = useMemo(
    () => Object.values(settings?.needs_budget || {}).reduce((s, v) => s + (v || 0), 0),
    [settings],
  )

  async function createGoal(e) {
    e.preventDefault()
    setSaving(true)
    setSaveError('')
    try {
      // With an id this updates the goal in place; without one it creates.
      const existing = editingGoalId ? goals.find((g) => g.id === editingGoalId) : null
      await db.upsertGoal(user.id, context, {
        ...(existing || {}),
        name: form.name,
        target_amount: parseFloat(form.targetAmount),
        deadline: form.deadline,
        why: form.why || null,
        priority: existing ? existing.priority : goals.length,
      })
      setForm(emptyForm)
      setShowForm(false)
      setEditingGoalId(null)
      refresh()
    } catch {
      // Never fail silently: a dead "Create" button with no explanation is the
      // worst possible outcome here.
      setSaveError(t('goals.saveError'))
    } finally {
      setSaving(false)
    }
  }

  async function addSavings(goal, rawAmount) {
    const num = parseFloat(rawAmount)
    if (!Number.isFinite(num) || num <= 0 || contributionLock.current) return false
    contributionLock.current = true
    setContributionBusy(true)
    setContributionMessage('')
    try {
    const prevPct = goal.target_amount > 0 ? Math.min(100, Math.round(((goal.saved_amount || 0) / goal.target_amount) * 100)) : 0
    // Filed as savings too — same as "set aside today" on Home — so it comes
    // off an account, shows in the month's numbers, and the coach and the
    // evening summary know it happened instead of asking for it again.
    const accounts = await db.listAccounts(user.id, context).catch(() => [])
    await db.addTransaction(user.id, context, {
      amount: num,
      date: todayStr(),
      comment: `${t('dashboard.checkinComment')}: ${goal.name}`,
      group: 'savings',
      category_key: 'goal',
      sub: null,
      account_id: getPayFrom(user.id, context, accounts || []) || null,
    })
    const updated = await db.addToGoalSavings(user.id, goal.id, num)
    const newPct = goal.target_amount > 0 ? Math.min(100, Math.round(((updated?.saved_amount || 0) / goal.target_amount) * 100)) : 0
    const milestone = crossedMilestone(prevPct, newPct)
    if (milestone) {
      setMilestoneHit({ pct: milestone, goalName: goal.name })
      setTimeout(() => setMilestoneHit(null), 4000)
    }
    setContributionMessage(t('goals.contributionRecorded', { amt: fmt(num), name: goal.name }))
    setContributingGoalId(null)
    setContributionAmount('')
    await db.checkInToday(user.id, context).catch(() => {})
    refresh()
    return true
    } catch {
      setContributionMessage(t('bills.error'))
      return false
    } finally {
      contributionLock.current = false
      setContributionBusy(false)
    }
  }

  async function saveSuggestedContribution(event, goal) {
    event.preventDefault()
    const saved = await addSavings(goal, suggestedAmount)
    if (saved) setSearchParams({})
  }

  function startEditGoal(goal) {
    setEditingGoalId(goal.id)
    setForm({
      name: goal.name,
      targetAmount: String(goal.target_amount ?? ''),
      deadline: goal.deadline ? String(goal.deadline).slice(0, 10) : '',
      why: goal.why || '',
    })
    setSaveError('')
    setShowForm(true)
  }

  function closeGoalForm() {
    setShowForm(false)
    setEditingGoalId(null)
    setForm(emptyForm)
  }

  async function removeGoal(id) {
    setDeletingGoal(null)
    await db.deleteGoal(user.id, id).catch(() => setSaveError(t('goals.saveError')))
    // Its photo goes too, files included.
    if (goalImage(user, id)) removeGoalImage(user, id).then(setUser).catch(() => {})
    refresh()
  }

  return (
    <div className="screen-goals flex flex-col min-h-[100svh] max-w-app mx-auto w-full">
      <TourGuide
        userId={user?.id}
        context={context}
        screenKey="goals"
        steps={TOURS.goals}
        lang={lang}
        active={tourActive}
        onActiveChange={setTourActive}
      />
      <TopBar title={t('goals.title')} onHelp={() => setTourActive(true)} />
      <div className="flex-1 px-4 py-4 space-y-4">
        {celebrate && (
          <Card className="bg-savings/10 border-savings/30 text-center !p-4">
            <p className="text-2xl">🏆</p>
            <p className="text-sm font-semibold mt-1">{celebrate}</p>
          </Card>
        )}
        {contributionMessage && <p role="status" className="glass rounded-xl p-3 text-sm">{contributionMessage}</p>}
        {milestoneHit && (
          <Card className="bg-primary/10 border-primary/30 text-center">
            <p className="text-sm font-medium">{t('goals.milestoneToast', { name: milestoneHit.goalName, pct: milestoneHit.pct })}</p>
          </Card>
        )}

        <Card className="!p-3.5 space-y-2">
          <button type="button" onClick={() => setGuideOpen((v) => !v)} className="w-full flex items-center justify-between text-left">
            <span className="text-sm font-semibold flex items-center gap-1.5">
              <Lightbulb size={14} className="text-primary shrink-0" /> {t('goals.guideTitle')}
            </span>
            <span className="text-xs text-primary shrink-0">{guideOpen ? '−' : t('goals.guideToggle')}</span>
          </button>
          {guideOpen && (
            <div className="space-y-2.5 pt-1">
              {GOAL_TIPS.map((tip) => (
                <div key={tip.id} className="bg-surface2 rounded-lg p-2.5">
                  <p className="text-sm font-medium">{pickLang(tip.title, lang)}</p>
                  <p className="text-xs text-muted mt-1 leading-relaxed">{pickLang(tip.body, lang)}</p>
                  <p className="text-[11px] text-muted/70 mt-1">— {pickLang(tip.source, lang)}</p>
                </div>
              ))}
            </div>
          )}
        </Card>
        {goals.length === 0 && !showForm && (
          <Card className="goals-launchpad !p-4 space-y-3 border-primary/20">
            <div>
              <p className="text-[10px] uppercase tracking-[.16em] text-primary font-bold">{t('goals.quickStart')}</p>
              <p className="font-display text-xl mt-1">{t('goals.direction')}</p>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {GOAL_PRESETS.map((preset) => (
                <button
                  key={preset.key}
                  type="button"
                  onClick={() => {
                    setForm({
                      name: pickLang(preset.name, lang),
                      targetAmount: String(preset.amount),
                      deadline: futureDate(preset.months),
                      why: '',
                    })
                    setShowForm(true)
                  }}
                  className="glass rounded-2xl p-3 text-left min-h-[98px] hover:border-primary/35 transition-all active:scale-[.98]"
                >
                  <IconCircle icon={preset.icon} className={preset.iconClass} size={34} iconSize={15} />
                  <p className="text-sm font-semibold mt-3 leading-tight">{pickLang(preset.name, lang)}</p>
                  <p className="text-[11px] text-muted mt-1 font-num">{fmt(preset.amount)} · {preset.months} {t('goals.monthShort')}</p>
                </button>
              ))}
            </div>
          </Card>
        )}

        {goals.map((goal) => {
          const isSuggestedGoal = suggestedGoalId === goal.id
          const plan = settings
            ? computeGoalPlan(
                { targetAmount: goal.target_amount, savedAmount: goal.saved_amount, deadline: goal.deadline },
                { monthlyIncome: deriveMonthlyIncome(transactions), monthlyNeeds: monthlyNeedsBudget },
              )
            : null
          const isOpen = openGoals.has(goal.id) || isSuggestedGoal || contributingGoalId === goal.id
          const thumb = goalImage(user, goal.id)
          const pct = Math.round(plan?.progressPct || 0)
          if (!isOpen) {
            // Folded: one line per goal, so ten goals still fit on a screen.
            return (
              <button key={goal.id} type="button" onClick={() => toggleGoal(goal.id)} className="glass rounded-[18px] w-full flex items-center gap-3 p-3 text-left">
                {thumb
                  ? <img src={thumb} alt="" className="w-11 h-11 rounded-xl object-cover shrink-0" />
                  : <span className="w-11 h-11 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0 font-semibold">{pct}%</span>}
                <span className="flex-1 min-w-0">
                  <span className="block text-sm font-semibold truncate">{goal.name}</span>
                  <span className="block h-1.5 rounded-full bg-white/10 mt-1.5 overflow-hidden"><span className="block h-full bg-primary rounded-full" style={{ width: `${pct}%` }} /></span>
                  <span className={`block text-[11px] mt-1 ${plan?.overdue ? 'text-wants' : 'text-muted'}`}>
                    {t('common.savedOfTarget', { saved: fmt(goal.saved_amount), target: fmt(goal.target_amount) })}{plan?.overdue ? ` · ${t('goals.overdueShort')}` : ''}
                  </span>
                </span>
                <ChevronDown size={16} className="text-muted shrink-0" />
              </button>
            )
          }
          return (
            <Card key={goal.id} className="goal-card goal-detail-card space-y-3">
              <button type="button" onClick={() => toggleGoal(goal.id)} className="w-full flex items-center justify-between text-xs text-muted -mb-1">
                <span>{t('goals.collapse')}</span>
                <ChevronDown size={16} className="rotate-180" />
              </button>
              <GoalPhoto goal={goal} pct={pct} />
              <div className="flex items-start justify-between">
                <div>
                  <p className="font-semibold">{goal.name}</p>
                  <p className="text-xs text-muted">{t('goals.until', { date: toDate(goal.deadline).toLocaleDateString('en-US') })}</p>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <button type="button" onClick={() => startEditGoal(goal)} className="text-xs text-primary font-medium py-2 -my-2">
                    {t('goals.edit')}
                  </button>
                  <button type="button" onClick={() => setDeletingGoal(goal)} className="text-xs text-muted py-2 -my-2">✕</button>
                </div>
              </div>

              {goal.why && <p className="text-xs text-muted italic bg-surface2 rounded-lg px-2.5 py-2">« {goal.why} »</p>}

              <BatteryProgress pct={plan?.progressPct || 0} label={t('common.savedOfTarget', { saved: fmt(goal.saved_amount), target: fmt(goal.target_amount) })} />

              {plan?.overdue && plan.remaining > 0 && (
                <div className="text-xs bg-wants/10 border border-wants/25 rounded-lg p-2.5 space-y-2">
                  <p className="text-text">{t('goals.overdue', { amt: fmt(plan.remaining) })}</p>
                  <button type="button" onClick={() => startEditGoal(goal)} className="text-primary font-medium">{t('goals.moveDeadline')}</button>
                </div>
              )}

              {plan && !plan.overdue && (
                <div className="text-xs text-muted space-y-1 bg-surface2 rounded-lg p-2.5" data-tour="goals-plan">
                  <p>{t('goals.perDay')}: <span className="text-text font-medium">{t('goals.perDayValue', { amt: fmt(plan.perDay) })}</span> ({t('goals.perMonth', { amt: fmt(plan.perMonth) })})</p>
                  <p>{t('goals.daysLeft')}: {plan.daysLeft}</p>
                  <p>{t('goals.requiredIncomeLabel')}: <span className="text-text font-medium">{fmt(plan.requiredDailyIncome)}</span></p>
                  {plan.hasGap ? (
                    <p className="text-text">
                      {t('goals.gapIntro', { amt: fmt(plan.dailyGap) })}{' '}
                      {plan.suggestedExtraDays ? t('goals.gapPushDeadline', { days: plan.suggestedExtraDays }) + ' ' : ''}{t('goals.gapCutWants')}
                    </p>
                  ) : (
                    <p className="text-savings">{t('goals.okMessage')}</p>
                  )}
                </div>
              )}

              {MILESTONES.filter((m) => plan?.progressPct >= m).length > 0 && (
                <div className="flex gap-1.5">
                  {MILESTONES.filter((m) => plan?.progressPct >= m).map((m) => (
                    <Pill key={m} className="bg-savings/10 text-savings">🏆 {m}%</Pill>
                  ))}
                </div>
              )}

              {isSuggestedGoal && (
                <form onSubmit={(event) => saveSuggestedContribution(event, goal)} className="bg-primary/10 border border-primary/25 rounded-xl p-3 space-y-2.5">
                  <p className="text-sm font-medium">{t('goals.coachContributionTitle')}</p>
                  <p className="text-xs text-muted">{t('goals.coachContributionHint')}</p>
                  <div className="flex items-end gap-2">
                    <Input label={t('goals.coachContributionAmount')} type="number" min="1" step="1" required value={suggestedAmount} onChange={(event) => setSuggestedAmount(event.target.value)} />
                    <Button type="submit" disabled={contributionBusy} className="!w-auto px-4 shrink-0">{t(contributionBusy ? 'common.saving' : 'goals.coachContributionSave')}</Button>
                  </div>
                </form>
              )}

              {contributingGoalId === goal.id && (
                <form
                  onSubmit={(event) => { event.preventDefault(); addSavings(goal, contributionAmount) }}
                  className="bg-primary/10 border border-primary/25 rounded-xl p-3 space-y-2.5"
                >
                  <p className="text-sm font-medium">{t('goals.addSavingsPromptShort', { name: goal.name })}</p>
                  <div className="flex items-end gap-2">
                    <Input label={t('goals.coachContributionAmount')} type="number" min="1" step="1" required autoFocus value={contributionAmount} onChange={(event) => setContributionAmount(event.target.value)} />
                    <Button type="submit" disabled={contributionBusy} className="!w-auto px-4 shrink-0">{t(contributionBusy ? 'common.saving' : 'goals.coachContributionSave')}</Button>
                  </div>
                  <button type="button" className="text-xs text-muted" onClick={() => { setContributingGoalId(null); setContributionAmount('') }}>{t('common.cancel')}</button>
                </form>
              )}

              <div className="flex items-center gap-2 flex-wrap">
                <Button variant="secondary" disabled={contributionBusy} onClick={() => { setContributionMessage(''); setContributionAmount(''); setContributingGoalId(contributingGoalId === goal.id ? null : goal.id) }} type="button" className="!w-auto flex-1">{t('goals.addSavingsToday')}</Button>
                <span data-tour="goals-reminder">
                  <GoalReminderButton goalId={goal.id} goalName={goal.name} />
                </span>
              </div>
              <Button variant="ghost" type="button" icon={Flag} onClick={() => setCompletingGoal(goal)} className="!min-h-9 !py-1.5 text-savings">
                {t('goals.complete')}
              </Button>
              <VisionPush goal={goal} />
            </Card>
          )
        })}

        {showForm ? (
          <Card>
            <form onSubmit={createGoal} className="space-y-3">
              <h2 className="font-semibold">{editingGoalId ? t('goals.editGoal') : t('goals.createGoal')}</h2>
              <div>
                <Input label={<span className="inline-flex items-center gap-1">{t('goals.name')} <InfoTag>{t('goals.nameHint')}</InfoTag></span>} required value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} placeholder={t('goals.namePlaceholder')} />
              </div>
              <Input label={t('goals.targetAmount')} type="number" required min="1" value={form.targetAmount} onChange={(e) => setForm((f) => ({ ...f, targetAmount: e.target.value }))} />
              <div>
                <Input label={<span className="inline-flex items-center gap-1">{t('goals.deadline')} <InfoTag>{t('goals.deadlineHint')}</InfoTag></span>} type="date" required value={form.deadline} onChange={(e) => setForm((f) => ({ ...f, deadline: e.target.value }))} />
              </div>
              <div>
                <label className="block text-sm mb-1">
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-muted">{t('goals.why')} <InfoTag>{t('goals.whyHint')}</InfoTag></span>
                </label>
                <textarea
                  value={form.why}
                  onChange={(e) => setForm((f) => ({ ...f, why: e.target.value }))}
                  placeholder={t('goals.whyPlaceholder')}
                  rows={2}
                  className="w-full bg-surface2 border border-border rounded-lg px-3 py-2.5 text-[15px] outline-none focus:border-primary resize-none"
                />
              </div>
              {saveError && <p className="text-xs text-wants">{saveError}</p>}
              <div className="flex gap-2">
                <Button variant="secondary" type="button" onClick={closeGoalForm}>{t('goals.cancel')}</Button>
                <Button type="submit" disabled={saving}>{saving ? t('goals.saving') : editingGoalId ? t('common.save') : t('goals.submitCreate')}</Button>
              </div>
            </form>
          </Card>
        ) : (
          <Button onClick={() => setShowForm(true)} type="button" data-tour="goals-new">{t('goals.newGoal')}</Button>
        )}

        {completedGoals.length > 0 && (
          <Card className="!p-4 space-y-3">
            <button type="button" onClick={() => setShowAchieved((v) => !v)} className="w-full flex items-center gap-2.5 text-left">
              <IconCircle icon={Trophy} className="bg-savings/10 text-savings" size={34} iconSize={16} />
              <span className="flex-1">
                <span className="block text-sm font-semibold">{t('goals.achievedTitle', { n: completedGoals.length })}</span>
                <span className="block text-xs text-muted">{t('goals.achievedTotal', { amt: fmt(completedGoals.reduce((sum, g) => sum + Number(g.target_amount || 0), 0)) })}</span>
              </span>
              <ChevronDown size={16} className={`text-muted transition-transform ${showAchieved ? 'rotate-180' : ''}`} />
            </button>
            {showAchieved && (
              <div className="space-y-2">
                {completedGoals.map((goal) => (
                  <div key={goal.id} className="bg-surface2 rounded-xl px-3 py-2.5 flex items-center gap-2.5">
                    <span className="text-lg">🏆</span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium truncate">{goal.name}</p>
                      <p className="text-[11px] text-muted">{fmt(goal.target_amount)} · {new Date(goal.completed_at).toLocaleDateString(lang, { day: 'numeric', month: 'long', year: 'numeric' })}</p>
                    </div>
                    <button type="button" onClick={() => reopenGoal(goal)} className="text-[11px] text-muted py-2 shrink-0">{t('goals.reopen')}</button>
                  </div>
                ))}
              </div>
            )}
          </Card>
        )}
      </div>
      {completingGoal && (
        <ConfirmDialog
          danger={false}
          message={t('goals.completeConfirm', { name: completingGoal.name })}
          confirmLabel={t('goals.completeYes')}
          onConfirm={() => completeGoal(completingGoal)}
          onCancel={() => setCompletingGoal(null)}
        />
      )}
      {deletingGoal && (
        <ConfirmDialog
          message={t('goals.deleteConfirmNamed', { name: deletingGoal.name })}
          confirmLabel={t('common.delete')}
          onConfirm={() => removeGoal(deletingGoal.id)}
          onCancel={() => setDeletingGoal(null)}
        />
      )}
    </div>
  )
}
