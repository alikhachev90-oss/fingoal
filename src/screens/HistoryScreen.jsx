import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { PieChart } from 'lucide-react'
import SpendingCalendar from '../components/SpendingCalendar'
import TransactionsScreen from './TransactionsScreen'
import { useApp } from '../context/AppContext'
import * as db from '../lib/db'
import { useDataVersion } from '../lib/useDataVersion'

// Where the money went: the month as a calendar, then every operation with a
// search. The category breakdown and month reports sit one tap away.
export default function HistoryScreen() {
  const { user, context, t } = useApp()
  const version = useDataVersion()
  const [transactions, setTransactions] = useState([])
  useEffect(() => {
    if (!user) return
    db.listTransactions(user.id, context).then(setTransactions).catch(() => setTransactions([]))
  }, [user, context, version])

  return (
    <div className="flex flex-col min-h-[100svh] max-w-app mx-auto w-full px-5 pt-5 pb-28 space-y-3">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">{t('nav.history')}</h1>
        <Link to="/insights" className="flex items-center gap-1.5 text-xs text-primary"><PieChart size={14} />{t('history.whereMoney')}</Link>
      </div>
      <SpendingCalendar transactions={transactions} />
      <TransactionsScreen embedded />
    </div>
  )
}
