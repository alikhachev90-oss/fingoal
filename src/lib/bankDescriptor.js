// Banks describe a card payment in their own shorthand: "SQ *JOES CF 4412",
// "TST* TACOS EL GORDO #12 LOS ANGELES CA", "POS DEBIT 12/19 WM SUPERCENTER".
// descriptorKey() boils that down to what stays the same from one payment to
// the next at the same place, so "this is bread" taught once applies to every
// later payment there.

const NOISE_PREFIXES = [
  /^(pos|ach|dbt|debit|credit|purchase|recurring|checkcard|check card|card|visa|mc|pmnt|payment)\b\s*(purchase|debit|authorized on|authorization|card)?\s*/i,
  /^purchase authorized on \d{1,2}\/\d{1,2}\s*/i,
  /^(sq|tst|sp|py|pp|paypal|dd|ddbr|in|ec|bt|par|fs|ckc|plb|zip|wl|lyft)\s*\*\s*/i,
]

export function descriptorKey(raw) {
  let s = String(raw || '').toLowerCase().trim()
  if (!s) return ''
  // "Zelle payment from ALEX STEMKOVSKY Conf# 8xk2…": the place is the person,
  // and the direction matters (a client paying vs paying rent).
  const zelle = s.match(/zelle\s+(?:payment|transfer)?\s*(from|to)\s+([a-z\u00c0-\u024f\u0400-\u04ff' ]+)/)
  if (zelle) return `zelle ${zelle[1]} ${zelle[2].trim().split(/\s+/).filter((w) => !/^(conf|for|on)$/.test(w)).slice(0, 2).join(' ')}`.trim()
  for (let pass = 0; pass < 3; pass++) {
    for (const re of NOISE_PREFIXES) s = s.replace(re, '')
  }
  s = s
    .replace(/\b\d{1,2}\/\d{1,2}(\/\d{2,4})?\b/g, ' ') // dates
    .replace(/[#*]\s*\d+/g, ' ') // store numbers
    .replace(/\b[a-z]*\d[a-z\d]*\b/g, ' ') // anything with digits: card tails, ids, phone
    .replace(/\b(ca|ny|tx|fl|nv|wa|az|il|usa|us)\b\s*$/g, ' ') // trailing state
    .replace(/[^a-z\u00c0-\u024f\u0400-\u04ff&' ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return s.split(' ').filter(Boolean).slice(0, 3).join(' ')
}

// How many learned places to keep on the account (the newest win).
export const MAX_MERCHANT_RULES = 300
