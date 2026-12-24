// Maps Plaid's `personal_finance_category` taxonomy onto this app's own
// needs/wants/savings category tree. Best-effort: falls back from the
// "detailed" category to the "primary" category to a generic "other" bucket
// so nothing gets silently dropped, but real accuracy will always be lower
// than a human choosing the category by hand — worth eyeballing after a sync.
const DETAILED_MAP = {
  FOOD_AND_DRINK_COFFEE: { group: 'wants', key: 'coffee' },
  FOOD_AND_DRINK_FAST_FOOD: { group: 'wants', key: 'cafe' },
  FOOD_AND_DRINK_RESTAURANT: { group: 'wants', key: 'cafe' },
  FOOD_AND_DRINK_VENDING_MACHINES: { group: 'wants', key: 'cafe' },
  FOOD_AND_DRINK_GROCERIES: { group: 'needs', key: 'groceries' },

  ENTERTAINMENT_STREAMING_SERVICES: { group: 'wants', key: 'subscriptions' },
  ENTERTAINMENT_MOVIES_AND_DVDS: { group: 'wants', key: 'entertainment' },
  ENTERTAINMENT_MUSIC_AND_AUDIO: { group: 'wants', key: 'entertainment' },
  ENTERTAINMENT_VIDEO_GAMES: { group: 'wants', key: 'entertainment' },
  ENTERTAINMENT_TV_AND_MOVIES: { group: 'wants', key: 'entertainment' },
  ENTERTAINMENT_CASINOS_AND_GAMBLING: { group: 'wants', key: 'entertainment' },

  GENERAL_MERCHANDISE_CLOTHING_AND_ACCESSORIES: { group: 'wants', key: 'clothes' },
  GENERAL_MERCHANDISE_GIFTS_AND_NOVELTIES: { group: 'wants', key: 'gifts' },
  GENERAL_MERCHANDISE_SPORTING_GOODS: { group: 'wants', key: 'hobby' },

  PERSONAL_CARE_GYMS_AND_FITNESS_CENTERS: { group: 'wants', key: 'hobby' },

  RENT_AND_UTILITIES_RENT: { group: 'needs', key: 'housing', sub: 'rent' },
  RENT_AND_UTILITIES_GAS_AND_ELECTRICITY: { group: 'needs', key: 'housing', sub: 'utilities' },
  RENT_AND_UTILITIES_WATER: { group: 'needs', key: 'housing', sub: 'utilities' },
  RENT_AND_UTILITIES_SEWAGE_AND_WASTE_MANAGEMENT: { group: 'needs', key: 'housing', sub: 'utilities' },
  RENT_AND_UTILITIES_INTERNET_AND_CABLE: { group: 'wants', key: 'subscriptions' },
  RENT_AND_UTILITIES_TELEPHONE: { group: 'wants', key: 'subscriptions' },

  TRANSPORTATION_GAS: { group: 'needs', key: 'transport', sub: 'fuel' },
  TRANSPORTATION_PARKING: { group: 'needs', key: 'transport', sub: 'parking' },
  TRANSPORTATION_TAXIS_AND_RIDE_SHARES: { group: 'needs', key: 'transport' },
  TRANSPORTATION_PUBLIC_TRANSIT_AND_TOLLS: { group: 'needs', key: 'transport' },

  LOAN_PAYMENTS_CAR_PAYMENT: { group: 'needs', key: 'transport', sub: 'payment' },
  LOAN_PAYMENTS_CREDIT_CARD_PAYMENT: { group: 'savings', key: 'debt_extra' },
  LOAN_PAYMENTS_PERSONAL_LOAN_PAYMENT: { group: 'savings', key: 'debt_extra' },
  LOAN_PAYMENTS_MORTGAGE_PAYMENT: { group: 'needs', key: 'housing', sub: 'rent' },

  MEDICAL_PRIMARY_CARE: { group: 'needs', key: 'health' },
  MEDICAL_DENTAL_CARE: { group: 'needs', key: 'health' },
  MEDICAL_PHARMACIES_AND_SUPPLEMENTS: { group: 'needs', key: 'health', sub: 'medicine' },

  // Plaid doesn't say which insurance (car, health, renters) — ask the person.
  GENERAL_SERVICES_INSURANCE: { group: 'needs', key: 'other', ask: true },

  TRANSFER_OUT_SAVINGS: { group: 'savings', key: 'emergency' },
  TRANSFER_OUT_INVESTMENT_AND_RETIREMENT_FUNDS: { group: 'savings', key: 'investments' },
}

const PRIMARY_MAP = {
  FOOD_AND_DRINK: { group: 'wants', key: 'cafe' },
  ENTERTAINMENT: { group: 'wants', key: 'entertainment' },
  GENERAL_MERCHANDISE: { group: 'wants', key: 'other' },
  RENT_AND_UTILITIES: { group: 'needs', key: 'housing' },
  TRANSPORTATION: { group: 'needs', key: 'transport' },
  LOAN_PAYMENTS: { group: 'savings', key: 'debt_extra' },
  MEDICAL: { group: 'needs', key: 'health' },
  PERSONAL_CARE: { group: 'wants', key: 'other' },
  GENERAL_SERVICES: { group: 'needs', key: 'other' },
  GOVERNMENT_AND_NON_PROFIT: { group: 'needs', key: 'other' },
  TRAVEL: { group: 'wants', key: 'other' },
  BANK_FEES: { group: 'needs', key: 'other' },
}

const GROCERS = ['costco', 'walmart', 'trader joe', 'whole foods', 'ralphs', 'vons', 'aldi', 'safeway', 'kroger', 'smart & final', 'smart and final', 'food 4 less', 'sprouts', 'albertsons', 'stater bros', 'h mart', 'northgate', 'superior grocers', 'grocery outlet', '99 ranch', 'erewhon', 'gelson']

// Money moving between your own accounts, or paying off a card whose
// purchases are already counted — importing these would double-count.
const SKIP_DETAILED = new Set([
  'LOAN_PAYMENTS_CREDIT_CARD_PAYMENT',
  'TRANSFER_IN_ACCOUNT_TRANSFER',
  'TRANSFER_OUT_ACCOUNT_TRANSFER',
  'TRANSFER_IN_SAVINGS',
  'TRANSFER_IN_CASH_ADVANCES_AND_LOANS',
])

// A Plaid transaction: positive `amount` = money OUT (an expense), negative =
// money IN. Returns {amount, date, comment, group, category_key, sub,
// external_id, pending} ready to insert, or null to skip.
export function mapPlaidTransaction(tx) {
  if (!tx || tx.amount === undefined || tx.amount === 0) return null
  const pfc = tx.personal_finance_category || {}
  // Zelle, Venmo and the like go to other people — a client paying, rent going
  // out — even when the bank files them as an "account transfer".
  const peer = /\b(zelle|venmo|cash app|cashapp|paypal|apple cash)\b/i.test(`${tx.name || ''} ${tx.merchant_name || ''}`)
  if (SKIP_DETAILED.has(pfc.detailed) && !(peer && pfc.detailed !== 'LOAN_PAYMENTS_CREDIT_CARD_PAYMENT')) return null
  const base = {
    date: tx.authorized_date || tx.date,
    comment: tx.merchant_name || tx.name || '',
    bank_name: tx.name || tx.merchant_name || '',
    sub: null,
    external_id: tx.transaction_id,
    pending: Boolean(tx.pending),
    unclear: false,
  }
  if (tx.amount < 0) {
    // Money in: pay, a refund, money from someone. Other inflows are skipped.
    if (pfc.primary === 'INCOME') {
      const key = pfc.detailed === 'INCOME_WAGES' || pfc.detailed === 'INCOME_SALARY'
        ? 'salary'
        : ['INCOME_DIVIDENDS', 'INCOME_INTEREST_EARNED', 'INCOME_RENTAL'].includes(pfc.detailed) ? 'passive' : 'other'
      return { ...base, amount: -tx.amount, group: 'income', category_key: key }
    }
    if (pfc.primary === 'TRANSFER_IN' || peer) return { ...base, amount: -tx.amount, group: 'income', category_key: 'transfer' }
    // Anything else coming back (a store refund, a reversed fee) arrives
    // under the original purchase's category. It isn't income: it takes the
    // purchase back, so it lowers spending in that category.
    const back = DETAILED_MAP[pfc.detailed] || PRIMARY_MAP[pfc.primary] || { group: 'wants', key: 'other' }
    if (back.group === 'savings') return { ...base, amount: -tx.amount, group: 'income', category_key: 'refund' }
    return { ...base, amount: tx.amount, group: back.group, category_key: back.key, sub: back.sub || null, refund: true }
  }
  if (pfc.primary === 'TRANSFER_IN') return null
  if (peer && pfc.primary === 'TRANSFER_OUT') {
    return { ...base, amount: tx.amount, group: 'wants', category_key: 'other', unclear: true }
  }
  // Warehouse and grocery chains come through as "general merchandise", which
  // filed a Costco food run as a want. By name they're groceries.
  const store = String(tx.merchant_name || tx.name || '').toLowerCase()
  const grocer = GROCERS.find((g) => store.includes(g))
  const known = (grocer && { group: 'needs', key: 'groceries' }) || DETAILED_MAP[pfc.detailed] || PRIMARY_MAP[pfc.primary]
  const mapped = known || { group: 'wants', key: 'other' }
  // Worth asking the person only when Plaid couldn't name the place or isn't
  // sure what it is. A known store (Amazon, Costco) filed under "other" is
  // fine as it is — asking about every one of those is just noise.
  const unclear = !tx.merchant_name || ['LOW', 'UNKNOWN'].includes(pfc.confidence_level) || Boolean(mapped.ask)
  return { ...base, amount: tx.amount, group: mapped.group, category_key: mapped.key, sub: mapped.sub || null, unclear }
}
