import { useEffect, useMemo, useState } from 'react'
import { HelpCircle, Check, PartyPopper } from 'lucide-react'
import TopBar from '../components/TopBar'
import { Card, Button, Input, EmptyState } from '../components/UI'
import { useApp } from '../context/AppContext'
import * as db from '../lib/db'
import { useDataVersion } from '../lib/useDataVersion'
import { suggestCategories, categoryLabel, pickLang } from '../lib/categories'
import { descriptorKey, MAX_MERCHANT_RULES } from '../lib/bankDescriptor'
import { fmtMoney } from '../lib/money'
import { tidyReview } from '../lib/plaidSync'

const GROUP_NAMES = {
  needs: { ru: 'Нужное', en: 'Needs', es: 'Necesidades', fr: 'Essentiel' },
  wants: { ru: 'Желания', en: 'Wants', es: 'Deseos', fr: 'Envies' },
  savings: { ru: 'Сбережения', en: 'Savings', es: 'Ahorros', fr: 'Épargne' },
}

// Bank lines the app couldn't make sense of by itself. The person says what
// it was in their own words ("хлеб"); the category follows from the words,
// and the place is remembered so its next payment sorts itself.
export default function ReviewScreen() {
  const { user, setUser, context, t, lang } = useApp()
  const version = useDataVersion()
  const [rows, setRows] = useState(null)

  const [tidying, setTidying] = useState(!user?.user_metadata?.review_tidied_v1)
  // First visit: sort out lines imported before the review rules improved.
  useEffect(() => {
    if (!user || user.user_metadata?.review_tidied_v1) return
    tidyReview()
      .then(() => db.getSession())
      .then((u) => { if (u) setUser(u) })
      .catch(() => {})
      .finally(() => { db.notifyChange(); setTidying(false) })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id])

  useEffect(() => {
    if (!user) return
    db.listTransactions(user.id, context)
      .then((list) => setRows(list.filter((x) => x.needs_review)))
      .catch(() => setRows([]))
  }, [user, context, version])

  async function resolve(row, { comment, group, key, sub }) {
    const placeKey = descriptorKey(row.bank_name || row.comment)
    // The same place may already wait further down the list — sort those too.
    const sameIds = placeKey
      ? rows.filter((r) => descriptorKey(r.bank_name || r.comment) === placeKey).map((r) => r.id)
      : [row.id]
    await db.updateTransactions(user.id, sameIds.length ? sameIds : [row.id], {
      comment, group, category_key: key, sub: sub || null, needs_review: false,
    })
    if (placeKey) {
      const rules = { ...(user.user_metadata?.merchant_rules || {}) }
      delete rules[placeKey]
      rules[placeKey] = { comment, group, category_key: key, sub: sub || null }
      const keys = Object.keys(rules)
      for (const k of keys.slice(0, Math.max(0, keys.length - MAX_MERCHANT_RULES))) delete rules[k]
      try { setUser(await db.saveUserMeta(user.id, { merchant_rules: rules })) } catch { /* the row itself is saved */ }
    }
  }

  return (
    <div className="flex flex-col min-h-[100svh] max-w-app mx-auto w-full">
      <TopBar title={t('review.title')} subtitle={t('review.subtitle')} />
      <div className="flex-1 px-4 py-4 space-y-3">
        {(rows === null || tidying) && <p className="text-sm text-muted text-center py-10">{t('common.loading')}</p>}
        {!tidying && rows?.length === 0 && <EmptyState icon={PartyPopper} title={t('review.emptyTitle')} subtitle={t('review.emptyBody')} />}
        {!tidying && (rows || []).map((row) => (
          <ReviewCard key={row.id} row={row} lang={lang} t={t} onResolve={(v) => resolve(row, v)} />
        ))}
      </div>
    </div>
  )
}

function ReviewCard({ row, lang, t, onResolve }) {
  const [text, setText] = useState('')
  const [picked, setPicked] = useState(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const guessed = row.comment && row.comment !== row.bank_name

  // What the words point to, plus "Other" so there's always something to pick.
  const suggestions = useMemo(() => {
    const found = suggestCategories(text, lang, 4).filter((s) => s.group !== 'income')
    const other = { group: 'wants', key: 'other', sub: null, label: categoryLabel('wants', 'other', lang) }
    return found.some((s) => same(s, other)) ? found : [...found, other]
  }, [text, lang])
  const matched = suggestions.length > 1 || suggestions[0]?.key !== 'other'
  // Typing changes the suggestions; the top one is chosen unless the person
  // taps another.
  const choice = picked && suggestions.some((s) => same(s, picked)) ? picked : suggestions[0] || null

  async function save(values) {
    setSaving(true)
    setError('')
    try {
      await onResolve(values)
    } catch (e) {
      setError(`${t('bank.error')} (${e.message})`)
      setSaving(false)
    }
  }

  return (
    <Card className="!p-4 space-y-3">
      <div className="flex items-start gap-2.5">
        <HelpCircle size={18} className="text-wants shrink-0 mt-0.5" />
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-sm">−{fmtMoney(row.amount, { decimals: true })} · {new Date(`${row.date}T12:00:00`).toLocaleDateString(lang, { day: 'numeric', month: 'short' })}</p>
          <p className="text-[11px] text-muted font-mono break-all mt-0.5">{row.bank_name || row.comment}</p>
          {guessed && (
            <p className="text-xs mt-1.5">
              {t('review.guess')} <span className="font-semibold">{row.comment}</span>
              <span className="text-muted"> · {categoryLabel(row.group, row.category_key, lang)}</span>
            </p>
          )}
        </div>
      </div>

      {guessed && !text && (
        <Button type="button" variant="secondary" icon={Check} disabled={saving}
          onClick={() => save({ comment: row.comment, group: row.group, key: row.category_key, sub: row.sub })}>
          {t('review.right')}
        </Button>
      )}

      <Input
        value={text}
        onChange={(e) => { setText(e.target.value); setPicked(null) }}
        placeholder={t('review.placeholder')}
        aria-label={t('review.placeholder')}
        maxLength={80}
      />

      {text.trim() && (
        <div className="flex flex-wrap gap-1.5">
          {!matched && <p className="text-xs text-muted w-full">{t('review.noMatch')}</p>}
          {suggestions.map((s) => (
            <button
              key={`${s.group}:${s.key}:${s.sub || ''}`}
              type="button"
              onClick={() => setPicked(s)}
              className={`text-xs px-2.5 py-1.5 rounded-full border transition-colors ${choice && same(s, choice) ? 'border-primary bg-primary/15 text-text' : 'border-white/10 text-muted'}`}
            >
              {pickLang(GROUP_NAMES[s.group], lang)} → {s.label}
            </button>
          ))}
        </div>
      )}

      {text.trim() && (
        <Button type="button" disabled={saving || !choice}
          onClick={() => save({ comment: text.trim(), group: choice.group, key: choice.key, sub: choice.sub })}>
          {saving ? t('common.saving') : t('review.save')}
        </Button>
      )}
      {error && <p className="text-xs text-wants">{error}</p>}
    </Card>
  )
}

function same(a, b) {
  return a.group === b.group && a.key === b.key && (a.sub || null) === (b.sub || null)
}
