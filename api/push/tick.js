import webpush from 'web-push'
import { createClient } from '@supabase/supabase-js'
import { buildDigest } from '../../src/lib/digest.js'
import { billStatus } from '../../src/lib/bills.js'
import { formatMoney } from '../../src/lib/money.js'
import { tr } from '../../src/lib/tr.js'

// Monthly payments (recurring_bills): a push on each reminder day the person
// picked — a week before, 3 days, the day before, the day itself — at their
// chosen time, unless already marked paid for that cycle.
function billReminders(bills, local, fired, lang, currency) {
  const out = []
  const money = (n) => formatMoney(n, currency, lang)
  for (const bill of bills || []) {
    const { due, daysLeft } = billStatus(bill, local.day)
    if (daysLeft < 0 || !(bill.lead_days || []).includes(daysLeft)) continue
    const [h, m] = String(bill.remind_time || '10:00').split(':').map(Number)
    const late = local.minutes - (h * 60 + m)
    const id = `rb_${bill.id}_${due}_${daysLeft}`
    if (fired.has(id) || late < 0 || late > GOAL_WINDOW_MIN) continue
    const what = `${bill.name} · ${money(bill.amount)}`
    const title = daysLeft === 0
      ? tr(lang, { ru: `Сегодня оплата: ${what}`, en: `Due today: ${what}`, es: `Vence hoy: ${what}`, fr: `À payer aujourd’hui : ${what}` })
      : daysLeft === 1
        ? tr(lang, { ru: `Завтра оплата: ${what}`, en: `Due tomorrow: ${what}`, es: `Vence mañana: ${what}`, fr: `À payer demain : ${what}` })
        : tr(lang, { ru: `Через ${daysLeft} дн. оплата: ${what}`, en: `Due in ${daysLeft} days: ${what}`, es: `Vence en ${daysLeft} días: ${what}`, fr: `À payer dans ${daysLeft} j : ${what}` })
    const body = daysLeft >= 3
      ? tr(lang, { ru: 'Проверь, хватает ли денег — время подсуетиться ещё есть.', en: 'Check the money is there — there’s still time to sort it out.', es: 'Revisa que alcance: aún hay tiempo para resolverlo.', fr: 'Vérifie que l’argent est là — il reste du temps pour s’organiser.' })
      : tr(lang, { ru: 'Оплатил — нажми «Оплачено», и до следующего месяца тишина.', en: 'Paid? Tap “Paid” and it stays quiet until next month.', es: '¿Pagado? Toca «Pagado» y no molesta hasta el mes que viene.', fr: 'Payé ? Touche « Payé » et c’est silence jusqu’au mois prochain.' })
    out.push({ id, title, body, url: '/bills' })
    fired.add(id)
  }
  return out
}

// Money between people with a due date: one push on that day, mid-morning.
function iouReminders(ious, local, fired, lang, currency) {
  const out = []
  const money = (n) => formatMoney(n, currency, lang)
  if (local.minutes < 10 * 60 || local.minutes > 10 * 60 + GOAL_WINDOW_MIN) return out
  for (const x of ious || []) {
    if (x.settled_at || String(x.due_date || '') !== local.day) continue
    const id = `iou_${x.id}_${x.due_date}`
    if (fired.has(id)) continue
    const title = x.direction === 'owed'
      ? tr(lang, { ru: `Сегодня должны вернуть: ${x.who} — ${money(x.amount)}`, en: `Due back today: ${x.who} — ${money(x.amount)}`, es: `Te pagan hoy: ${x.who} — ${money(x.amount)}`, fr: `On doit te rendre aujourd’hui : ${x.who} — ${money(x.amount)}` })
      : tr(lang, { ru: `Сегодня срок отдать: ${x.who} — ${money(x.amount)}`, en: `Pay back today: ${x.who} — ${money(x.amount)}`, es: `Hoy toca pagar: ${x.who} — ${money(x.amount)}`, fr: `À rendre aujourd’hui : ${x.who} — ${money(x.amount)}` })
    const body = x.note || tr(lang, { ru: 'Отметь в приложении, когда закроется.', en: 'Mark it in the app once it’s settled.', es: 'Márcalo en la app cuando se salde.', fr: 'Coche-le dans l’app une fois réglé.' })
    out.push({ id, title, body, url: '/ious' })
    fired.add(id)
  }
  return out
}

// Sends every reminder that has come due, to the person's devices, with the
// app closed. Called every few minutes (see .github/workflows/push-tick.yml).
// Reminders and push addresses live in each account's user_metadata (written
// by src/lib/serverReminders.js); what has been sent is recorded there too,
// so calling this twice never sends anything twice — which is also why it
// needs no secret.

const GOAL_WINDOW_MIN = 120 // a daily reminder still goes out up to 2h late, not later

function localParts(tz, date) {
  try {
    const f = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false })
    const p = Object.fromEntries(f.formatToParts(date).map((x) => [x.type, x.value]))
    const weekday = new Date(`${p.year}-${p.month}-${p.day}T12:00:00Z`).getUTCDay() || 7 // 1 = Monday … 7 = Sunday
    return { day: `${p.year}-${p.month}-${p.day}`, weekday, minutes: (Number(p.hour) % 24) * 60 + Number(p.minute) }
  } catch {
    return localParts('UTC', date)
  }
}

// Bill reminders (with an amount) still due from `day` to the end of that month.
function upcomingBills(reminders, day) {
  const monthEnd = `${day.slice(0, 7)}-31`
  return (reminders || [])
    .filter((r) => r.kind === 'bill' && Number(r.amount) > 0 && r.when)
    .filter((r) => { const d = String(r.when).slice(0, 10); return d >= day && d <= monthEnd })
    .reduce((s, r) => s + Number(r.amount), 0)
}

export default async function handler(req, res) {
  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return res.status(500).json({ error: 'push_backend_not_configured' })
  }
  webpush.setVapidDetails('mailto:a.likhachev90@gmail.com', process.env.VITE_VAPID_PUBLIC_KEY, process.env.PUSH_VAPID_PRIVATE_KEY)
  const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })

  // Health: remember when the every-minute Supabase job (supabase/cron.sql,
  // which calls through pg_net) last reached us, and report it on ?status=1.
  const HEALTH = { bucket: 'goal-images', path: '_health/cron.json' }
  if (req.query?.status) {
    const { data } = await supabase.storage.from(HEALTH.bucket).download(HEALTH.path).catch(() => ({ data: null }))
    const last = data ? JSON.parse(await data.text()).at : null
    return res.status(200).json({ ok: true, cron_last_at: last, minutes_ago: last ? Math.round((Date.now() - new Date(last).getTime()) / 60000) : null })
  }
  if (/pg_net/i.test(req.headers['user-agent'] || '')) {
    await supabase.storage.createBucket(HEALTH.bucket, { public: true }).catch(() => {})
    await supabase.storage.from(HEALTH.bucket).upload(HEALTH.path, JSON.stringify({ at: new Date().toISOString() }), { contentType: 'application/json', upsert: true }).catch(() => {})
  }

  const now = new Date()
  let sent = 0
  let checked = 0

  // Monthly payments and money between people live in their own tables:
  // read them once for everyone, then hand each person theirs.
  const [{ data: allBills }, { data: allIous }] = await Promise.all([
    supabase.from('recurring_bills').select('*'),
    supabase.from('ious').select('*').is('settled_at', null).not('due_date', 'is', null),
  ])
  const byUser = (rows) => (rows || []).reduce((map, r) => { (map[r.user_id] ||= []).push(r); return map }, {})
  const billsByUser = byUser(allBills)
  const iousByUser = byUser(allIous)

  for (let page = 1; page < 50; page++) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 1000 })
    if (error) return res.status(500).json({ error: error.message })
    const users = data?.users || []

    for (const user of users) {
      const meta = user.user_metadata || {}
      const subs = Array.isArray(meta.push_subs) ? meta.push_subs : []
      const reminders = Array.isArray(meta.push_reminders) ? meta.push_reminders : []
      if (!subs.length) continue
      checked += 1

      const fired = new Set(meta.push_fired || [])
      const goalLast = { ...(meta.push_goal_last || {}) }
      const local = localParts(meta.tz || 'UTC', now)
      const due = []

      for (const r of reminders) {
        if (r.kind === 'bill') {
          const at = new Date(r.when).getTime()
          // Anything more than a day overdue was missed for good — don't dig it up.
          if (!fired.has(r.id) && at <= now.getTime() && at > now.getTime() - 86400000) {
            due.push(r)
            fired.add(r.id)
          }
        } else if (r.kind === 'weekly' && r.time) {
          const [h, m] = r.time.split(':').map(Number)
          const late = local.minutes - (h * 60 + m)
          if (local.weekday === Number(r.weekday) && goalLast[r.id] !== local.day && late >= 0 && late <= GOAL_WINDOW_MIN) {
            due.push(r)
            goalLast[r.id] = local.day
          }
        } else if ((r.kind === 'goal' || r.kind === 'daily') && r.time) {
          const [h, m] = r.time.split(':').map(Number)
          const late = local.minutes - (h * 60 + m)
          if (goalLast[r.id] !== local.day && late >= 0 && late <= GOAL_WINDOW_MIN) {
            due.push(r)
            goalLast[r.id] = local.day
          }
        }
      }
      due.push(...billReminders(billsByUser[user.id], local, fired, meta.lang || 'ru', meta.currency || 'USD'))
      due.push(...iouReminders(iousByUser[user.id], local, fired, meta.lang || 'ru', meta.currency || 'USD'))
      // Evening summary (on unless turned off in Settings), once a day at the
      // person's chosen local time. Their data is read only when it's due.
      const digest = meta.digest || {}
      if (digest.on !== false) {
        const [dh, dm] = String(digest.time || '21:00').split(':').map(Number)
        const late = local.minutes - (dh * 60 + dm)
        if (goalLast.digest !== local.day && late >= 0 && late <= GOAL_WINDOW_MIN) {
          const since = new Date(now.getTime() - 120 * 86400000).toISOString().slice(0, 10)
          const [{ data: tx }, { data: settings }, { data: goals }] = await Promise.all([
            supabase.from('transactions').select('*').eq('user_id', user.id).eq('context', 'personal').gte('date', since),
            supabase.from('context_settings').select('*').eq('user_id', user.id).eq('context', 'personal').maybeSingle(),
            supabase.from('goals').select('*').eq('user_id', user.id).eq('context', 'personal').order('priority'),
          ])
          const { title, body } = buildDigest({ transactions: tx || [], settings, goals: (goals || []).filter((g) => !g.completed_at), day: local.day, lang: meta.lang, saveRate: Number.isFinite(Number(meta.save_rate)) ? Number(meta.save_rate) : 5, currency: meta.currency || 'USD', upcomingBills: upcomingBills(meta.push_reminders, local.day) })
          due.push({ id: 'digest', title, body, url: '/dashboard' })
          goalLast.digest = local.day
        }
      }
      if (!due.length) continue

      const dead = new Set()
      for (const r of due) {
        const payload = JSON.stringify({ title: r.title || 'Finterio', body: r.body || '', tag: r.id, url: r.url || (r.kind === 'goal' ? '/goals' : '/dashboard'), image: r.image })
        await Promise.allSettled(
          subs.map(async (s) => {
            try {
              await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 3600, urgency: 'high' })
              sent += 1
            } catch (err) {
              if (err.statusCode === 404 || err.statusCode === 410) dead.add(s.endpoint)
            }
          }),
        )
      }

      // Re-read right before writing: the phone may have saved something
      // (a category, a photo, new reminders) while pushes were going out,
      // and writing back the copy read at the start would erase it.
      const { data: fresh } = await supabase.auth.admin.getUserById(user.id)
      const latest = fresh?.user?.user_metadata || meta
      await supabase.auth.admin.updateUserById(user.id, {
        user_metadata: {
          ...latest,
          push_fired: [...fired].slice(-100),
          push_goal_last: goalLast,
          push_subs: (Array.isArray(latest.push_subs) ? latest.push_subs : subs).filter((s) => !dead.has(s.endpoint)),
        },
      })
    }
    if (users.length < 1000) break
  }

  return res.status(200).json({ ok: true, checked, sent, at: now.toISOString() })
}
