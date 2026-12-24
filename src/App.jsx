import { useEffect, lazy, Suspense } from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { AppProvider, useApp } from './context/AppContext'
import { getBackground } from './lib/backgrounds'
import { checkDueReminders } from './lib/reminders'
import { syncServerReminders } from './lib/serverReminders'
import { syncBanksIfDue } from './lib/plaidSync'
import { getGoalReminder, checkGoalReminderDue } from './lib/goalReminders'
import { computeGoalPlan, deriveMonthlyIncome } from './lib/finance'
import * as db from './lib/db'
import AuthScreen from './screens/AuthScreen'
import OnboardingScreen from './screens/OnboardingScreen'
// Screens reached from a menu load on first visit, so opening the app only
// downloads what the main tabs need. If the app was open across a deploy, the
// old file is gone: reload onto the new build (at most once a minute, so a
// real outage can't loop) instead of showing an empty screen.
function lazyScreen(load) {
  return lazy(() => load().catch((err) => {
    let recent = false
    try {
      recent = Date.now() - Number(sessionStorage.getItem('fintera_chunk_reload') || 0) < 60000
      if (!recent) sessionStorage.setItem('fintera_chunk_reload', String(Date.now()))
    } catch { /* ignore */ }
    if (recent) throw err
    window.location.reload()
    return new Promise(() => {})
  }))
}
const TaxEstimateScreen = lazyScreen(() => import('./screens/TaxEstimateScreen'))
const ReportScreen = lazyScreen(() => import('./screens/ReportScreen'))
const ConnectBankScreen = lazyScreen(() => import('./screens/ConnectBankScreen'))
const AccountsScreen = lazyScreen(() => import('./screens/AccountsScreen'))
const SettingsScreen = lazyScreen(() => import('./screens/SettingsScreen'))
const DebtsScreen = lazyScreen(() => import('./screens/DebtsScreen'))
const EarnScreen = lazyScreen(() => import('./screens/EarnScreen'))
const CoachScreen = lazyScreen(() => import('./screens/CoachScreen'))
const ReviewScreen = lazyScreen(() => import('./screens/ReviewScreen'))
const BillsScreen = lazyScreen(() => import('./screens/BillsScreen'))
const IousScreen = lazyScreen(() => import('./screens/IousScreen'))
const InsightsScreen = lazyScreen(() => import('./screens/InsightsScreen'))
const LessonsScreen = lazyScreen(() => import('./screens/LessonsScreen'))
const TransactionsScreen = lazyScreen(() => import('./screens/TransactionsScreen'))
import FeedbackButton from './components/FeedbackButton'
import TabPager from './components/TabPager'
import BottomNav from './components/BottomNav'
import { todayStr } from './lib/dates'

// Bill reminders: shown right away if the app is open when one comes due,
// and copied to the account so the server can push them with the app closed
// (lib/serverReminders.js).
function ReminderWatcher() {
  const { user, context, lang } = useApp()
  // Keep the account's copy (what the closed-app push works from) current —
  // including after a language switch, so pushes arrive in the new language.
  useEffect(() => {
    if (user) syncServerReminders(user)
  }, [user, lang])
  // Linked bank: a quiet pull of new transactions when the app opens or
  // comes back to the front (the server also syncs on the bank's webhook).
  useEffect(() => {
    if (!user) return
    syncBanksIfDue()
    const onVisible = () => { if (document.visibilityState === 'visible') syncBanksIfDue() }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [user])
  useEffect(() => {
    if (!user) return
    checkDueReminders(user.id, context)
    const id = setInterval(() => checkDueReminders(user.id, context), 45000)
    return () => clearInterval(id)
  }, [user, context])
  return null
}

// Daily goal check-in reminder — polls once a minute while the app is open,
// fires at most once per goal per day at the user-picked time. With the app
// closed the server sends it instead (lib/serverReminders.js).
function GoalReminderWatcher() {
  const { user, context, lang } = useApp()
  useEffect(() => {
    if (!user) return
    async function tick() {
      const [settings, goals, checkins, transactions] = await Promise.all([
        db.getSettings(user.id, context),
        db.listGoals(user.id, context),
        db.getCheckins(user.id, context),
        db.listTransactions(user.id, context),
      ])
      if (!settings || !goals.length) return
      const monthlyIncome = deriveMonthlyIncome(transactions)
      const today = todayStr()
      const checkedInToday = checkins.some((c) => c.date === today)
      const monthlyNeeds = Object.values(settings.needs_budget || {}).reduce((s, v) => s + (v || 0), 0)
      for (const goal of goals) {
        const reminder = getGoalReminder(user.id, context, goal.id)
        if (!reminder || !reminder.enabled) continue
        const plan = computeGoalPlan(
          { targetAmount: goal.target_amount, savedAmount: goal.saved_amount, deadline: goal.deadline },
          { monthlyIncome, monthlyNeeds },
        )
        checkGoalReminderDue(user.id, context, goal, plan, checkedInToday, lang)
      }
    }
    tick()
    const id = setInterval(tick, 60000)
    return () => clearInterval(id)
  }, [user, context, lang])
  return null
}

function RequireAuth({ children }) {
  const { user, t } = useApp()
  if (user === undefined) {
    return <div className="min-h-[100svh] flex items-center justify-center text-muted">{t('common.loading')}</div>
  }
  if (!user) return <Navigate to="/auth" replace />
  return children
}

function RouteLoading() {
  const { t } = useApp()
  return <div className="min-h-[100svh] flex items-center justify-center text-muted">{t('common.loading')}</div>
}

function Shell() {
  return (
    <>
    <ReminderWatcher />
    <GoalReminderWatcher />
    <FeedbackButton />
    <Suspense fallback={<RouteLoading />}>
    <Routes>
      <Route path="/auth" element={<AuthScreen />} />
      <Route path="/onboarding" element={<RequireAuth><OnboardingScreen /></RequireAuth>} />
      {['/dashboard', '/history', '/entry', '/goals', '/more'].map((path) => (
        <Route key={path} path={path} element={<RequireAuth><TabPager /></RequireAuth>} />
      ))}
      <Route path="/taxes" element={<RequireAuth><TaxEstimateScreen /></RequireAuth>} />
      <Route path="/reports" element={<RequireAuth><ReportScreen /></RequireAuth>} />
      <Route path="/bank" element={<RequireAuth><ConnectBankScreen /></RequireAuth>} />
      <Route path="/accounts" element={<RequireAuth><AccountsScreen /></RequireAuth>} />
      <Route path="/settings" element={<RequireAuth><SettingsScreen /></RequireAuth>} />
      <Route path="/debts" element={<RequireAuth><DebtsScreen /></RequireAuth>} />
      <Route path="/earn" element={<RequireAuth><EarnScreen /></RequireAuth>} />
      <Route path="/coach" element={<RequireAuth><CoachScreen /></RequireAuth>} />
      <Route path="/review" element={<RequireAuth><ReviewScreen /></RequireAuth>} />
      <Route path="/bills" element={<RequireAuth><BillsScreen /></RequireAuth>} />
      <Route path="/insights" element={<RequireAuth><InsightsScreen /></RequireAuth>} />
      <Route path="/lessons" element={<RequireAuth><LessonsScreen /></RequireAuth>} />
      <Route path="/transactions" element={<RequireAuth><TransactionsScreen /></RequireAuth>} />
      <Route path="/ious" element={<RequireAuth><IousScreen /></RequireAuth>} />
      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes>
    </Suspense>
    {/* One bar for the whole app: it outlives route changes, so it can
        glide away when you go deeper and glide back when you return. */}
    <BottomNav />
    </>
  )
}

// Reads the chosen backdrop (Settings → Внешний вид) and hands it to the
// ambient layer as a CSS variable, so switching it is instant and never
// touches any other component.
function AmbientShell() {
  const { background } = useApp()
  const preset = getBackground(background)
  return (
    <div className={`app-ambient theme-${background} w-full max-w-app min-h-[100svh]`} style={{ '--app-bg-image': preset.css }}>
      <BrowserRouter>
        <Shell />
      </BrowserRouter>
    </div>
  )
}

export default function App() {
  return (
    <AppProvider>
      <AmbientShell />
    </AppProvider>
  )
}
