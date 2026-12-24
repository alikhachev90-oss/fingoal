import { Link } from 'react-router-dom'
import { CalendarClock, CreditCard, HandCoins, Landmark, Building2, Sparkles, PieChart, GraduationCap, Receipt, TrendingUp, FileBarChart, Settings, ChevronRight } from 'lucide-react'
import { useApp } from '../context/AppContext'

// Everything that isn't needed every day, in one calm list.
const GROUPS = [
  { title: 'more.money', items: [
    { to: '/bills', icon: CalendarClock, key: 'more.bills' },
    { to: '/debts', icon: CreditCard, key: 'more.debts' },
    { to: '/ious', icon: HandCoins, key: 'more.ious' },
    { to: '/accounts', icon: Landmark, key: 'more.accounts' },
    { to: '/bank', icon: Building2, key: 'more.bank' },
  ] },
  { title: 'more.help', items: [
    { to: '/coach', icon: Sparkles, key: 'more.coach' },
    { to: '/insights', icon: PieChart, key: 'more.insights' },
    { to: '/lessons', icon: GraduationCap, key: 'more.lessons' },
  ] },
  { title: 'more.extra', items: [
    { to: '/taxes', icon: Receipt, key: 'more.taxes' },
    { to: '/earn', icon: TrendingUp, key: 'more.earn' },
    { to: '/reports', icon: FileBarChart, key: 'more.reports' },
    { to: '/settings', icon: Settings, key: 'more.settings' },
  ] },
]

export default function MoreScreen() {
  const { t } = useApp()
  return (
    <div className="flex flex-col min-h-[100svh] max-w-app mx-auto w-full px-5 pt-5 pb-28 space-y-4">
      <h1 className="text-xl font-semibold">{t('nav.more')}</h1>
      {GROUPS.map((g) => (
        <section key={g.title} className="space-y-1.5">
          <p className="text-[11px] uppercase tracking-wide text-muted px-1">{t(g.title)}</p>
          <div className="glass rounded-[18px] divide-y divide-white/5">
            {g.items.map(({ to, icon: Icon, key }) => (
              <Link key={to} to={to} className="flex items-center gap-3 px-4 py-3">
                <Icon size={18} className="text-primary shrink-0" />
                <span className="flex-1 text-sm">{t(key)}</span>
                <ChevronRight size={16} className="text-muted" />
              </Link>
            ))}
          </div>
        </section>
      ))}
    </div>
  )
}
