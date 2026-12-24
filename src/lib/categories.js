// 50/30/20 category tree + keyword map for autocomplete & AI-style suggestions.

// Plain-language labels on purpose — no "Needs/Wants" jargon on screen. The
// English 50/30/20 terms still live in the Lessons content, where there's
// room to explain them; everywhere else people should read their own language.
export const GROUP_LABELS = {
  needs: { ru: 'Обязательное', en: 'Needs', es: "Necesidades", fr: "Essentiel" },
  wants: { ru: 'Необязательное', en: 'Wants', es: "Deseos", fr: "Envies" },
  savings: { ru: 'Накопления', en: 'Savings', es: "Ahorros", fr: "Épargne" },
  income: { ru: 'Доход', en: 'Income', es: "Ingresos", fr: "Revenus" },
}

// A sub-category is {key, label:{ru,en}, hint:{ru,en}}. `hint` exists because
// people genuinely don't know where things like car insurance or a home
// repair belong (a recurring bill vs. a one-off, a car cost vs. a house
// cost) — the whole point of this file is to answer that question inline,
// not make the user guess.
export const CATEGORY_TREE = {
  needs: [
    {
      key: 'housing',
      label: { ru: 'Жильё', en: 'Housing', es: "Vivienda", fr: "Logement" },
      subs: [
        { key: 'rent', label: { ru: 'Аренда', en: 'Rent', es: "Alquiler", fr: "Loyer" }, hint: { ru: 'Ежемесячный платёж за съём жилья или ипотека.', en: 'Your monthly rent or mortgage payment.' } },
        { key: 'utilities', label: { ru: 'Коммуналка', en: 'Utilities', es: "Servicios del hogar", fr: "Charges" }, hint: { ru: 'Свет, вода, газ, отопление, вывоз мусора — регулярные счета за само жильё.', en: 'Electricity, water, gas, heat, trash — the recurring bills for the place itself.' } },
        { key: 'household', label: { ru: 'Быт (уборка, мелочи по дому)', en: 'Household (cleaning, small home items)', es: "Hogar y limpieza", fr: "Entretien du logement" }, hint: { ru: 'Уборщица, лампочки, бытовая химия, мелкий инвентарь — то, что нужно для жизни в доме, но не сама аренда и не коммуналка.', en: 'A cleaner, lightbulbs, cleaning supplies, small household items — things you need to live in the place, but not the rent or utility bill itself.' } },
        { key: 'repair', label: { ru: 'Ремонт', en: 'Repairs', es: "Reparaciones", fr: "Réparations" }, hint: { ru: 'Разовый ремонт или починка — не регулярный платёж, а конкретная работа (покрасить стену, починить кран).', en: 'A one-off repair or fix — not a recurring bill, a specific job (painting a wall, fixing a leak).' } },
      ],
    },
    { key: 'groceries', label: { ru: 'Продукты', en: 'Groceries', es: "Alimentación", fr: "Courses" }, subs: [] },
    {
      key: 'transport',
      label: { ru: 'Транспорт', en: 'Transport', es: "Transporte", fr: "Transport" },
      subs: [
        { key: 'payment', label: { ru: 'Платёж за авто', en: 'Car payment', es: "Cuota del coche", fr: "Mensualité automobile" }, hint: { ru: 'Ежемесячный кредитный/лизинговый платёж за саму машину.', en: 'The monthly loan or lease payment on the car itself.' } },
        { key: 'fuel', label: { ru: 'Топливо', en: 'Fuel', es: "Combustible", fr: "Carburant" }, hint: { ru: 'Бензин/заправка — переменная трата, зависит от того, сколько ездите.', en: 'Gas — a variable cost that depends on how much you drive.' } },
        { key: 'insurance', label: { ru: 'Страховка авто', en: 'Car insurance', es: "Seguro del coche", fr: "Assurance automobile" }, hint: { ru: 'Регулярный (обычно раз в полгода-год) обязательный платёж за страховку машины — да, это тоже Транспорт, а не отдельная категория «страховки».', en: "A regular (usually every 6-12 months) required payment for car insurance — yes, this is Transport too, not a separate \"insurance\" category." } },
        { key: 'maintenance', label: { ru: 'Обслуживание', en: 'Maintenance', es: "Mantenimiento", fr: "Entretien" }, hint: { ru: 'Замена масла, шиномонтаж, мелкий ремонт машины — нерегулярные, но обязательные траты на содержание авто.', en: 'Oil changes, tire swaps, small repairs — irregular but necessary costs of keeping the car running.' } },
        { key: 'tax', label: { ru: 'Налог на авто', en: 'Vehicle tax', es: "Impuesto del vehículo", fr: "Taxe automobile" }, hint: { ru: 'Ежегодный транспортный налог/регистрация.', en: 'Annual vehicle tax or registration fee.' } },
        { key: 'parking', label: { ru: 'Парковка', en: 'Parking', es: "Aparcamiento", fr: "Stationnement" }, hint: { ru: 'Платная парковка, включая абонементы.', en: 'Paid parking, including monthly passes.' } },
        { key: 'transit', label: { ru: 'Общественный транспорт', en: 'Public transport', es: "Transporte público", fr: "Transports en commun" }, hint: { ru: 'Метро, автобус, электричка, проездной — и такси, если машины нет.', en: 'Metro, bus, train, travel pass — and taxis if you have no car.' } },
      ],
    },
    {
      key: 'connectivity',
      label: { ru: 'Связь и интернет', en: 'Phone & internet', es: "Móvil e internet", fr: "Téléphone et internet" },
      subs: [
        { key: 'mobile', label: { ru: 'Мобильная связь', en: 'Mobile plan', es: "Plan móvil", fr: "Forfait mobile" }, hint: { ru: 'Ежемесячный платёж за телефон.', en: 'Your monthly phone bill.' } },
        { key: 'internet', label: { ru: 'Домашний интернет', en: 'Home internet', es: "Internet en casa", fr: "Internet à domicile" }, hint: { ru: 'Интернет и ТВ дома — счёт за связь, а не за жильё.', en: 'Home internet and TV — a connectivity bill, not a housing one.' } },
      ],
    },
    {
      key: 'health',
      label: { ru: 'Здоровье', en: 'Health', es: "Salud", fr: "Santé" },
      subs: [
        { key: 'insurance', label: { ru: 'Страховка', en: 'Insurance', es: "Seguro", fr: "Assurance" }, hint: { ru: 'Регулярный платёж за медстраховку.', en: 'Your regular health insurance payment.' } },
        { key: 'medicine', label: { ru: 'Лекарства', en: 'Medicine', es: "Medicamentos", fr: "Médicaments" }, hint: { ru: 'Аптека, рецептурные и безрецептурные препараты.', en: 'Pharmacy, prescription and over-the-counter medicine.' } },
        { key: 'doctor', label: { ru: 'Приём врача', en: 'Doctor visit', es: "Consulta médica", fr: "Consultation médicale" }, hint: { ru: 'Оплата самого визита/приёма — то, что не покрыла страховка.', en: 'The cost of the visit itself — whatever insurance didn\'t cover.' } },
      ],
    },
    {
      key: 'kids',
      label: { ru: 'Дети и образование', en: 'Kids & education', es: "Hijos y educación", fr: "Enfants et études" },
      subs: [
        { key: 'childcare', label: { ru: 'Садик/няня', en: 'Daycare/nanny', es: "Guardería o niñera", fr: "Crèche ou nounou" }, hint: { ru: 'Регулярная оплата присмотра за ребёнком.', en: 'Regular payment for childcare.' } },
        { key: 'school', label: { ru: 'Школа и кружки', en: 'School and activities', es: "Colegio y actividades", fr: "École et activités" }, hint: { ru: 'Школа, секции, репетиторы, школьные сборы.', en: 'School, clubs, tutoring, school fees.' } },
        { key: 'courses', label: { ru: 'Своё обучение', en: 'Your own studies', es: "Tu formación", fr: "Vos études" }, hint: { ru: 'Курсы и учёба, которые нужны для работы. Учёба для удовольствия — это Хобби.', en: 'Courses and study you need for work. Learning for fun is a Hobby.' } },
      ],
    },
    { key: 'pets', label: { ru: 'Питомцы', en: 'Pets', es: "Mascotas", fr: "Animaux" }, subs: [] },
    {
      key: 'debt',
      label: { ru: 'Платежи по кредитам', en: 'Loan payments', es: "Pagos de préstamos", fr: "Remboursements de prêts" },
      subs: [],
    },
    { key: 'taxes', label: { ru: 'Налоги', en: 'Taxes', es: "Impuestos", fr: "Impôts" }, subs: [] },
    { key: 'other', label: { ru: 'Другое (обязательное)', en: 'Other (essential)', es: "Otros gastos esenciales", fr: "Autres dépenses essentielles" }, subs: [] },
  ],
  wants: [
    { key: 'cafe', label: { ru: 'Кафе/рестораны', en: 'Cafes/restaurants', es: "Cafés y restaurantes", fr: "Cafés et restaurants" }, subs: [] },
    { key: 'coffee', label: { ru: 'Кофе на вынос', en: 'Coffee to go', es: "Café para llevar", fr: "Café à emporter" }, subs: [] },
    { key: 'entertainment', label: { ru: 'Развлечения', en: 'Entertainment', es: "Entretenimiento", fr: "Loisirs" }, subs: [] },
    { key: 'subscriptions', label: { ru: 'Подписки', en: 'Subscriptions', es: "Suscripciones", fr: "Abonnements" }, subs: [] },
    { key: 'clothes', label: { ru: 'Одежда', en: 'Clothes', es: "Ropa", fr: "Vêtements" }, subs: [] },
    { key: 'gifts', label: { ru: 'Подарки', en: 'Gifts', es: "Regalos", fr: "Cadeaux" }, subs: [] },
    { key: 'sport', label: { ru: 'Спорт и фитнес', en: 'Sport & fitness', es: "Deporte y gimnasio", fr: "Sport et fitness" }, subs: [] },
    { key: 'hobby', label: { ru: 'Хобби', en: 'Hobby', es: "Aficiones", fr: "Passions" }, subs: [] },
    { key: 'other', label: { ru: 'Другое (необязательное)', en: 'Other (discretionary)', es: "Otros gastos opcionales", fr: "Autres envies" }, subs: [] },
  ],
  savings: [
    { key: 'emergency', label: { ru: 'Подушка безопасности', en: 'Emergency fund', es: "Fondo de emergencia", fr: "Fonds d’urgence" }, subs: [] },
    { key: 'investments', label: { ru: 'Инвестиции', en: 'Investments', es: "Inversiones", fr: "Investissements" }, subs: [] },
    { key: 'goal', label: { ru: 'На цель', en: 'Toward a goal', es: 'Para una meta', fr: 'Pour un objectif' }, subs: [] },
    { key: 'debt_extra', label: { ru: 'Гашу долг сверх минимума', en: 'Paying off debt faster', es: "Pagar deuda más rápido", fr: "Rembourser plus vite" }, subs: [] },
  ],
  // Money coming in — tagged with a source account so accounts.jsx can show
  // real balances (income adds, spending subtracts), not just card debt.
  income: [
    { key: 'salary', label: { ru: 'Зарплата', en: 'Salary', es: "Salario", fr: "Salaire" }, subs: [] },
    { key: 'transfer', label: { ru: 'Перевод от кого-то', en: 'Money from someone', es: "Dinero de alguien", fr: "Argent reçu" }, subs: [] },
    { key: 'gift', label: { ru: 'Подарили деньги', en: 'Money as a gift', es: "Dinero de regalo", fr: "Argent offert" }, subs: [] },
    { key: 'refund', label: { ru: 'Возврат/кэшбек', en: 'Refund/cashback', es: "Reembolso", fr: "Remboursement" }, subs: [] },
    // Money your money earned — the number the whole Formula climbs toward.
    { key: 'passive', label: { ru: 'Пассивный доход (проценты, дивиденды, аренда)', en: 'Passive income (interest, dividends, rent)', es: 'Ingreso pasivo (intereses, dividendos, alquiler)', fr: 'Revenu passif (intérêts, dividendes, loyers)' }, subs: [] },
    { key: 'other', label: { ru: 'Другое', en: 'Other', es: "Otros", fr: "Autres" }, subs: [] },
  ],
}

// Resolve a bilingual {ru,en} field (or a plain string, for backward compat) to one language.
export function pickLang(field, lang = 'ru') {
  if (field && typeof field === 'object' && !Array.isArray(field)) return field[lang] || field.en || field.ru
  return field
}

// --------------------------------------------------------- your own categories
// Categories and sub-categories a person adds themselves ("Табак" under
// Необязательное, "Чаевые" under Доход). The key is the label itself behind a
// `u_` prefix, so a stored transaction still reads correctly on a device that
// hasn't loaded the list yet — the name travels inside the key.
// Shape: { cats: { wants: ['Табак'] }, subs: { 'needs:transport': ['Мойка'] } }
let custom = { cats: {}, subs: {} }

export const CUSTOM_PREFIX = 'u_'
export const customKey = (label) => CUSTOM_PREFIX + label.trim()
export const isCustomKey = (key) => typeof key === 'string' && key.startsWith(CUSTOM_PREFIX)

export function setCustomCategories(data) {
  custom = { cats: { ...(data?.cats || {}) }, subs: { ...(data?.subs || {}) }, at: data?.at || 0 }
}
export function getCustomCategories() {
  return custom
}

function customSubs(group, key) {
  return (custom.subs[`${group}:${key}`] || []).map((label) => ({ key: customKey(label), label, hint: null, custom: true }))
}

// The built-in tree with the person's own additions folded in.
export function categoryTree() {
  const out = {}
  for (const [group, cats] of Object.entries(CATEGORY_TREE)) {
    const own = (custom.cats[group] || []).map((label) => ({ key: customKey(label), label, subs: [], custom: true }))
    out[group] = [...cats, ...own].map((c) => ({ ...c, subs: [...(c.subs || []), ...customSubs(group, c.key)] }))
  }
  return out
}

export function findCategory(group, key) {
  const builtIn = CATEGORY_TREE[group]?.find((c) => c.key === key)
  if (builtIn) return { ...builtIn, subs: [...(builtIn.subs || []), ...customSubs(group, key)] }
  if (isCustomKey(key)) return { key, label: key.slice(CUSTOM_PREFIX.length), subs: customSubs(group, key), custom: true }
  return undefined
}

export function categoryLabel(group, key, lang = 'ru') {
  return pickLang(findCategory(group, key)?.label, lang) || key
}

export function findSub(group, key, subKey) {
  return findCategory(group, key)?.subs?.find((s) => s.key === subKey) || null
}

// Resolves a stored `sub` value to a display label. Falls back to the raw
// stored value itself so older data (saved before subs had stable keys)
// still renders something sensible instead of an empty/undefined string.
export function subLabel(group, key, subKey, lang = 'ru') {
  if (!subKey) return null
  const s = findSub(group, key, subKey)
  if (s) return pickLang(s.label, lang)
  return isCustomKey(subKey) ? subKey.slice(CUSTOM_PREFIX.length) : subKey
}

export function subHint(group, key, subKey, lang = 'ru') {
  const s = findSub(group, key, subKey)
  return s ? pickLang(s.hint, lang) : null
}

export function flatCategories(lang = 'ru') {
  const out = []
  const tree = categoryTree()
  for (const group of Object.keys(tree)) {
    for (const c of tree[group]) {
      out.push({ group, key: c.key, label: pickLang(c.label, lang), subs: c.subs })
    }
  }
  return out
}

// keyword -> { group, key, sub?, explanation }
// `words` covers Russian input, `wordsEn`/`wordsEs`/`wordsFr` the others — all
// are checked regardless of UI language, since a user may type in any of them.
const KEYWORD_RULES = [
  { words: ['кофе с собой', 'кофе на вынос', 'старбакс', 'кофейня'], wordsEs: ["café para llevar", "starbucks", "cafetería"], wordsFr: ["café à emporter", "starbucks", "coffee shop"], wordsEn: ['coffee to go', 'starbucks', 'coffee shop'], group: 'wants', key: 'coffee', explanation: { ru: 'Кофе на вынос — регулярная необязательная трата, поэтому это хотелки, а не обязательное (Продукты).', en: 'Coffee to go is a regular discretionary expense, so it\'s Wants, not Needs (Groceries).', es: "El café para llevar es un gasto opcional habitual: va en Deseos, no en Necesidades (Alimentación).", fr: "Le café à emporter est une dépense facultative régulière : c’est Envies, pas Essentiel (Courses)." } },
  { words: ['кофе'], wordsEs: ["café"], wordsFr: ["café"], wordsEn: ['coffee'], group: 'wants', key: 'coffee', explanation: { ru: 'Похоже на кофе навынос — отнесли в хотелки → Кофе на вынос. Если это зёрна/кофе домой из магазина — измените на обязательное → Продукты.', en: 'Looks like coffee to go — filed under Wants → Coffee to go. If this is beans/coffee for home from the store, change it to Needs → Groceries.', es: "Parece café para llevar — va en Deseos → Café para llevar. Si es café para casa del súper, cámbialo a Necesidades → Alimentación.", fr: "On dirait un café à emporter — classé dans Envies → Café à emporter. Si c’est du café pour la maison, passe-le en Essentiel → Courses." } },
  { words: ['кафе', 'ресторан', 'бар', 'обед вне дома', 'ужин в ресторане', 'фастфуд', 'макдак', 'kfc'], wordsEs: ["restaurante", "bar", "comida rápida", "almuerzo fuera", "cena fuera"], wordsFr: ["restaurant", "resto", "bar", "fast-food", "déjeuner dehors", "dîner dehors"], wordsEn: ['cafe', 'restaurant', 'bar', 'dining out', 'fast food', 'mcdonald'], group: 'wants', key: 'cafe', explanation: { ru: 'Еда вне дома — дискреционная трата (хотелки), в отличие от покупки продуктов домой.', en: 'Eating out is discretionary (Wants), unlike buying groceries for home.', es: "Comer fuera es un gasto opcional (Deseos), a diferencia de la compra para casa.", fr: "Manger dehors est une dépense facultative (Envies), contrairement aux courses pour la maison." } },
  { words: ['продукты', 'магазин', 'супермаркет', 'ашан', 'пятерочка', 'перекресток', 'вкусвилл', 'хлеб', 'молоко', 'яйца', 'мясо', 'овощи', 'фрукты', 'еда домой', 'вода', 'сыр', 'курица'], wordsEs: ["supermercado", "súper", "comida", "walmart", "costco", "mercado", "pan", "leche", "huevos"], wordsFr: ["courses", "supermarché", "épicerie", "walmart", "costco", "pain", "lait", "œufs"], wordsEn: ['groceries', 'supermarket', 'grocery store', 'trader joe', 'whole foods', 'bread', 'milk', 'eggs', 'food for home', 'ralphs', 'vons', 'aldi', 'target', 'safeway', 'kroger'], group: 'needs', key: 'groceries', explanation: { ru: 'Покупка продуктов для дома — обязательная трата (обязательное).', en: 'Buying groceries for home is an essential expense (Needs).', es: "La compra para casa es un gasto esencial (Necesidades).", fr: "Les courses pour la maison sont une dépense essentielle (Essentiel)." } },
  { words: ['аренда', 'квартплата', 'снять квартиру'], wordsEs: ["renta", "alquiler"], wordsFr: ["loyer"], wordsEn: ['rent', 'lease'], group: 'needs', key: 'housing', sub: 'rent', explanation: { ru: 'Аренда жилья — обязательная трата (обязательное → Жильё).', en: 'Rent is an essential expense (Needs → Housing).', es: "El alquiler es un gasto esencial (Necesidades → Vivienda).", fr: "Le loyer est une dépense essentielle (Essentiel → Logement)." } },
  { words: ['коммуналка', 'жкх', 'свет', 'вода счет', 'электричество'], wordsEs: ["luz", "agua", "electricidad", "servicios", "gas natural"], wordsFr: ["électricité", "facture d’eau", "charges"], wordsEn: ['utilities', 'electricity bill', 'water bill'], group: 'needs', key: 'housing', sub: 'utilities', explanation: { ru: 'Коммунальные платежи — обязательное → Жильё.', en: 'Utility bills — Needs → Housing.', es: "Servicios del hogar — Necesidades → Vivienda.", fr: "Charges du logement — Essentiel → Logement." } },
  { words: ['уборщица', 'клининг', 'лампочка', 'бытовая химия'], wordsEs: ["limpieza", "productos de limpieza", "foco"], wordsFr: ["ménage", "produits ménagers", "ampoule"], wordsEn: ['cleaner', 'cleaning service', 'lightbulb'], group: 'needs', key: 'housing', sub: 'household', explanation: { ru: 'Быт по дому (уборка, мелочи) — обязательное → Жильё → Быт, отдельно от аренды и коммуналки.', en: 'Household stuff (cleaning, small items) — Needs → Housing → Household, separate from rent and utilities.', es: "Cosas del hogar (limpieza, artículos pequeños) — Necesidades → Vivienda → Hogar y limpieza, aparte del alquiler y los servicios.", fr: "Entretien (ménage, petits articles) — Essentiel → Logement → Entretien du logement, à part du loyer et des charges." } },
  { words: ['ремонт квартиры', 'ремонт дома'], wordsEs: ["reparación de casa", "remodelación"], wordsFr: ["réparation maison", "travaux"], wordsEn: ['home repair', 'renovation'], group: 'needs', key: 'housing', sub: 'repair', explanation: { ru: 'Ремонт жилья отнесён к обязательное → Жильё.', en: 'Home repairs are filed under Needs → Housing.', es: "Las reparaciones de la casa van en Necesidades → Vivienda.", fr: "Les réparations de la maison vont dans Essentiel → Logement." } },
  { words: ['бензин', 'заправка', 'топливо', 'азс'], wordsEs: ["gasolina", "gasolinera", "combustible"], wordsFr: ["essence", "carburant", "station-service"], wordsEn: ['gas', 'fuel', 'gas station'], group: 'needs', key: 'transport', sub: 'fuel', explanation: { ru: 'Топливо для машины — обязательная трата (обязательное → Транспорт).', en: 'Fuel for the car is an essential expense (Needs → Transport).', es: "La gasolina del coche es un gasto esencial (Necesidades → Transporte).", fr: "Le carburant de la voiture est une dépense essentielle (Essentiel → Transport)." } },
  { words: ['такси', 'убер', 'yandex go', 'каршеринг', 'метро', 'автобус', 'проездной', 'электричка'], wordsEs: ["taxi", "uber", "lyft", "metro", "autobús", "camión"], wordsFr: ["taxi", "uber", "lyft", "métro", "bus", "navigo"], wordsEn: ['taxi', 'uber', 'lyft', 'car share', 'metro', 'subway', 'bus', 'train ticket', 'transit pass'], group: 'needs', key: 'transport', sub: 'transit', explanation: { ru: 'Поездки отнесли к обязательное → Транспорт → Общественный транспорт. Если это была развлекательная поездка — можно изменить на хотелки → Развлечения.', en: 'Filed under Needs → Transport → Public transport. If it was a recreational trip, you can change it to Wants → Entertainment.', es: "Va en Necesidades → Transporte → Transporte público. Si fue un viaje de ocio, puedes cambiarlo a Deseos → Entretenimiento.", fr: "Classé dans Essentiel → Transport → Transports en commun. Si c’était une sortie loisir, tu peux le passer en Envies → Loisirs." } },
  { words: ['мобильная связь', 'телефон счет', 'оператор связи', 'пополнил телефон'], wordsEs: ["teléfono", "celular", "plan móvil", "recarga"], wordsFr: ["téléphone", "forfait mobile", "portable"], wordsEn: ['phone bill', 'mobile plan', 'cell phone'], group: 'needs', key: 'connectivity', sub: 'mobile', explanation: { ru: 'Счёт за телефон — обязательное → Связь и интернет.', en: 'Your phone bill — Needs → Phone & internet.', es: "Tu factura del móvil — Necesidades → Móvil e internet.", fr: "Ta facture de téléphone — Essentiel → Téléphone et internet." } },
  { words: ['интернет', 'вайфай', 'провайдер'], wordsEs: ["internet", "wifi"], wordsFr: ["internet", "wifi", "box"], wordsEn: ['internet', 'wifi', 'broadband'], group: 'needs', key: 'connectivity', sub: 'internet', explanation: { ru: 'Домашний интернет — обязательное → Связь и интернет, а не коммуналка.', en: 'Home internet — Needs → Phone & internet, not utilities.', es: "Internet en casa — Necesidades → Móvil e internet, no servicios.", fr: "Internet à la maison — Essentiel → Téléphone et internet, pas les charges." } },
  { words: ['садик', 'детский сад', 'няня'], wordsEs: ["guardería", "niñera"], wordsFr: ["crèche", "nounou", "baby-sitter"], wordsEn: ['daycare', 'nanny', 'babysitter'], group: 'needs', key: 'kids', sub: 'childcare', explanation: { ru: 'Присмотр за ребёнком — обязательное → Дети и образование.', en: 'Childcare — Needs → Kids & education.', es: "Cuidado de niños — Necesidades → Hijos y educación.", fr: "Garde d’enfants — Essentiel → Enfants et études." } },
  { words: ['школа', 'кружок', 'репетитор', 'секция'], wordsEs: ["escuela", "colegio", "tutor", "clases"], wordsFr: ["école", "soutien scolaire", "cours"], wordsEn: ['school', 'tutor', 'after school'], group: 'needs', key: 'kids', sub: 'school', explanation: { ru: 'Школа и занятия ребёнка — обязательное → Дети и образование.', en: 'School and kids\' activities — Needs → Kids & education.', es: "Colegio y actividades de los niños — Necesidades → Hijos y educación.", fr: "École et activités des enfants — Essentiel → Enfants et études." } },
  { words: ['корм', 'ветеринар', 'кот', 'собака', 'питомец', 'зоомагазин'], wordsEs: ["veterinario", "comida para perro", "comida para gato", "mascota"], wordsFr: ["vétérinaire", "croquettes", "animalerie"], wordsEn: ['pet food', 'vet', 'pet store', 'litter'], group: 'needs', key: 'pets', explanation: { ru: 'Расходы на питомца — обязательное → Питомцы.', en: 'Pet costs — Needs → Pets.', es: "Gastos de mascotas — Necesidades → Mascotas.", fr: "Frais pour animaux — Essentiel → Animaux." } },
  { words: ['платеж по кредиту', 'кредит', 'ипотека платеж', 'займ', 'минимальный платеж'], wordsEs: ["pago de préstamo", "préstamo", "pago mínimo"], wordsFr: ["remboursement de prêt", "prêt", "mensualité"], wordsEn: ['loan payment', 'student loan', 'minimum payment', 'credit payment'], group: 'needs', key: 'debt', explanation: { ru: 'Обязательный платёж по кредиту — обязательное → Платежи по кредитам. Если платишь сверх минимума — это накопления → Гашу долг сверх минимума.', en: 'A required loan payment — Needs → Loan payments. Anything above the minimum is Savings → Paying off debt faster.', es: "Un pago obligatorio de préstamo — Necesidades → Pagos de préstamos. Lo que pases del mínimo va en Ahorros → Pagar deuda más rápido.", fr: "Un remboursement de prêt obligatoire — Essentiel → Remboursements de prêts. Ce qui dépasse le minimum va dans Épargne → Rembourser plus vite." } },
  { words: ['налог', 'налоги', 'ндфл', 'налоговая'], wordsEs: ["impuesto", "impuestos"], wordsFr: ["impôt", "impôts"], wordsEn: ['tax', 'taxes', 'irs'], group: 'needs', key: 'taxes', explanation: { ru: 'Налоги — обязательное → Налоги.', en: 'Taxes — Needs → Taxes.', es: "Impuestos — Necesidades → Impuestos.", fr: "Impôts — Essentiel → Impôts." } },
  { words: ['спортзал', 'зал', 'фитнес', 'абонемент в зал', 'йога', 'бассейн'], wordsEs: ["gimnasio", "gym", "yoga", "piscina"], wordsFr: ["salle de sport", "gym", "yoga", "piscine"], wordsEn: ['gym', 'fitness', 'yoga', 'pool', 'gym membership'], group: 'wants', key: 'sport', explanation: { ru: 'Спортзал и занятия спортом — хотелки → Спорт и фитнес.', en: 'Gym and sport — Wants → Sport & fitness.', es: "Gimnasio y deporte — Deseos → Deporte y gimnasio.", fr: "Salle de sport et sport — Envies → Sport et fitness." } },
  { words: ['страховка авто', 'осаго', 'каско'], wordsEs: ["seguro de auto", "seguro del coche"], wordsFr: ["assurance auto", "assurance voiture"], wordsEn: ['car insurance', 'auto insurance'], group: 'needs', key: 'transport', sub: 'insurance', explanation: { ru: 'Автостраховка — обязательное → Транспорт (регулярная обязательная трата, не отдельная категория).', en: 'Car insurance — Needs → Transport (a regular required expense, not its own category).', es: "Seguro del coche — Necesidades → Transporte (un gasto fijo obligatorio, no una categoría aparte).", fr: "Assurance auto — Essentiel → Transport (une dépense fixe obligatoire, pas une catégorie à part)." } },
  { words: ['масло поменял', 'замена масла', 'шиномонтаж', 'ремонт машины', 'сто'], wordsEs: ["cambio de aceite", "llantas", "taller", "mecánico"], wordsFr: ["vidange", "pneus", "garage", "réparation voiture"], wordsEn: ['oil change', 'tire change', 'car repair', 'car maintenance'], group: 'needs', key: 'transport', sub: 'maintenance', explanation: { ru: 'Обслуживание машины (масло, шины, мелкий ремонт) — обязательное → Транспорт → Обслуживание.', en: 'Car maintenance (oil, tires, small repairs) — Needs → Transport → Maintenance.', es: "Mantenimiento del coche (aceite, llantas, reparaciones) — Necesidades → Transporte → Mantenimiento.", fr: "Entretien de la voiture (vidange, pneus, petites réparations) — Essentiel → Transport → Entretien." } },
  { words: ['налог на авто', 'транспортный налог'], wordsEs: ["tenencia", "impuesto vehicular"], wordsFr: ["taxe véhicule", "carte grise"], wordsEn: ['car tax', 'vehicle tax'], group: 'needs', key: 'transport', sub: 'tax', explanation: { ru: 'Транспортный налог — обязательное → Транспорт.', en: 'Vehicle tax — Needs → Transport.', es: "Impuesto del vehículo — Necesidades → Transporte.", fr: "Taxe sur le véhicule — Essentiel → Transport." } },
  { words: ['парковка'], wordsEs: ["estacionamiento", "parking", "aparcamiento"], wordsFr: ["parking", "stationnement"], wordsEn: ['parking'], group: 'needs', key: 'transport', sub: 'parking', explanation: { ru: 'Парковка — обязательное → Транспорт.', en: 'Parking — Needs → Transport.', es: "Estacionamiento — Necesidades → Transporte.", fr: "Stationnement — Essentiel → Transport." } },
  { words: ['автоплатеж за авто', 'кредит на машину', 'платеж за авто', 'лизинг авто'], wordsEs: ["pago del coche", "crédito automotriz"], wordsFr: ["crédit auto", "leasing"], wordsEn: ['car payment', 'auto loan', 'car lease'], group: 'needs', key: 'transport', sub: 'payment', explanation: { ru: 'Регулярный платёж за автомобиль — обязательное → Транспорт.', en: 'A recurring car payment — Needs → Transport.', es: "Una cuota mensual del coche — Necesidades → Transporte.", fr: "Une mensualité de voiture — Essentiel → Transport." } },
  { words: ['лекарств', 'аптека', 'таблетки'], wordsEs: ["farmacia", "medicinas", "medicamento"], wordsFr: ["pharmacie", "médicaments"], wordsEn: ['medicine', 'pharmacy', 'pills'], group: 'needs', key: 'health', sub: 'medicine', explanation: { ru: 'Лекарства — обязательная трата (обязательное → Здоровье).', en: 'Medicine is an essential expense (Needs → Health).', es: "Los medicamentos son un gasto esencial (Necesidades → Salud).", fr: "Les médicaments sont une dépense essentielle (Essentiel → Santé)." } },
  { words: ['медстраховка', 'дмс', 'страховка здоровье'], wordsEs: ["seguro médico"], wordsFr: ["mutuelle", "assurance santé"], wordsEn: ['health insurance'], group: 'needs', key: 'health', sub: 'insurance', explanation: { ru: 'Медстраховка — обязательное → Здоровье.', en: 'Health insurance — Needs → Health.', es: "Seguro médico — Necesidades → Salud.", fr: "Assurance santé — Essentiel → Santé." } },
  { words: ['врач', 'прием врача', 'стоматолог'], wordsEs: ["doctor", "médico", "dentista"], wordsFr: ["médecin", "docteur", "dentiste"], wordsEn: ['doctor', 'dentist'], group: 'needs', key: 'health', sub: 'doctor', explanation: { ru: 'Оплата приёма врача — обязательное → Здоровье → Приём врача.', en: 'Paying for a doctor visit — Needs → Health → Doctor visit.', es: "Pago de una consulta — Necesidades → Salud → Consulta médica.", fr: "Paiement d’une consultation — Essentiel → Santé → Consultation médicale." } },
  { words: ['подписк', 'netflix', 'spotify', 'youtube premium', 'подписка'], wordsEs: ["suscripción", "netflix", "spotify"], wordsFr: ["abonnement", "netflix", "spotify"], wordsEn: ['subscription', 'netflix', 'spotify', 'youtube premium'], group: 'wants', key: 'subscriptions', explanation: { ru: 'Подписки на сервисы — необязательная регулярная трата (хотелки).', en: 'Service subscriptions are a recurring discretionary expense (Wants).', es: "Las suscripciones son un gasto opcional recurrente (Deseos).", fr: "Les abonnements sont une dépense facultative récurrente (Envies)." } },
  { words: ['одежда', 'обувь', 'кроссовки', 'куртка'], wordsEs: ["ropa", "zapatos", "tenis", "chamarra"], wordsFr: ["vêtements", "chaussures", "baskets", "veste"], wordsEn: ['clothes', 'shoes', 'sneakers', 'jacket'], group: 'wants', key: 'clothes', explanation: { ru: 'Одежда/обувь — дискреционная трата (хотелки), если это не рабочая форма.', en: 'Clothes/shoes are discretionary (Wants), unless it\'s a required work uniform.', es: "La ropa y el calzado son opcionales (Deseos), salvo un uniforme obligatorio de trabajo.", fr: "Vêtements et chaussures sont facultatifs (Envies), sauf un uniforme de travail obligatoire." } },
  { words: ['подарок', 'подарки'], wordsEs: ["regalo", "regalos"], wordsFr: ["cadeau", "cadeaux"], wordsEn: ['gift', 'present'], group: 'wants', key: 'gifts', explanation: { ru: 'Подарки — хотелки → Подарки.', en: 'Gifts — Wants → Gifts.', es: "Regalos — Deseos → Regalos.", fr: "Cadeaux — Envies → Cadeaux." } },
  { words: ['кино', 'концерт', 'театр', 'игры', 'games', 'стим', 'steam'], wordsEs: ["cine", "concierto", "teatro", "juegos"], wordsFr: ["cinéma", "concert", "théâtre", "jeux"], wordsEn: ['movie', 'concert', 'theater', 'games', 'steam'], group: 'wants', key: 'entertainment', explanation: { ru: 'Развлечения — необязательная трата (хотелки).', en: 'Entertainment is a discretionary expense (Wants).', es: "El entretenimiento es un gasto opcional (Deseos).", fr: "Les loisirs sont une dépense facultative (Envies)." } },
  { words: ['хобби', 'спортзал доп', 'курсы рисования'], wordsEs: ["afición", "pasatiempo"], wordsFr: ["loisir créatif", "passion"], wordsEn: ['hobby', 'art class'], group: 'wants', key: 'hobby', explanation: { ru: 'Хобби — хотелки → Хобби.', en: 'Hobby — Wants → Hobby.', es: "Afición — Deseos → Aficiones.", fr: "Passion — Envies → Passions." } },
  { words: ['инвестиц', 'брокер', 'акции', 'облигации', 'etf'], wordsEs: ["inversión", "acciones", "bonos", "etf"], wordsFr: ["investissement", "actions", "obligations", "etf"], wordsEn: ['invest', 'broker', 'stocks', 'bonds', 'etf'], group: 'savings', key: 'investments', explanation: { ru: 'Это откладывание/инвестирование денег, а не трата — отнесено к накопления → Инвестиции.', en: 'This is setting aside/investing money, not spending — filed under Savings → Investments.', es: "Esto es apartar/invertir dinero, no un gasto — va en Ahorros → Inversiones.", fr: "C’est mettre de côté/investir, pas dépenser — classé dans Épargne → Investissements." } },
  { words: ['подушка', 'резерв', 'заначка', 'отложил'], wordsEs: ["fondo de emergencia", "ahorro", "aparté"], wordsFr: ["fonds d’urgence", "épargne", "mis de côté"], wordsEn: ['emergency fund', 'savings buffer'], group: 'savings', key: 'emergency', explanation: { ru: 'Пополнение финансовой подушки — накопления → Подушка безопасности.', en: 'Adding to your emergency fund — Savings → Emergency fund.', es: "Aporte a tu fondo de emergencia — Ahorros → Fondo de emergencia.", fr: "Versement sur ton fonds d’urgence — Épargne → Fonds d’urgence." } },
  { words: ['допплатеж по кредиту', 'досрочное погашение', 'гашение долга сверху'], wordsEs: ["pago extra", "abono a deuda"], wordsFr: ["remboursement anticipé", "paiement en plus"], wordsEn: ['extra debt payment', 'early payoff'], group: 'savings', key: 'debt_extra', explanation: { ru: 'Дополнительный платёж по долгу сверх минимального — накопления → Допплатежи по долгам.', en: 'An extra payment on a debt beyond the minimum — Savings → Extra debt payments.', es: "Un pago extra a una deuda por encima del mínimo — Ahorros → Pagar deuda más rápido.", fr: "Un paiement en plus du minimum sur une dette — Épargne → Rembourser plus vite." } },
  { words: ['зарплата', 'получил зарплату', 'аванс'], wordsEs: ["sueldo", "salario", "nómina", "quincena"], wordsFr: ["salaire", "paie", "paye"], wordsEn: ['salary', 'paycheck', 'payday'], group: 'income', key: 'salary', explanation: { ru: 'Поступление денег — Доход → Зарплата.', en: 'Money coming in — Income → Salary.', es: "Dinero que entra — Ingresos → Salario.", fr: "Argent qui rentre — Revenus → Salaire." } },
  { words: ['мне перевели', 'пришел перевод', 'перевели деньги', 'zelle', 'venmo пришло'], wordsEs: ["me transfirieron", "zelle recibido", "me mandaron"], wordsFr: ["virement reçu", "on m’a envoyé"], wordsEn: ['sent me', 'received transfer', 'zelle received'], group: 'income', key: 'transfer', explanation: { ru: 'Поступление денег — Доход → Перевод.', en: 'Money coming in — Income → Transfer.', es: "Dinero que entra — Ingresos → Dinero de alguien.", fr: "Argent qui rentre — Revenus → Argent reçu." } },
  { words: ['мне подарили', 'подарили деньги'], wordsEs: ["me regalaron"], wordsFr: ["on m’a offert"], wordsEn: ['gifted me', 'received as a gift'], group: 'income', key: 'gift', explanation: { ru: 'Поступление денег — Доход → Подарок.', en: 'Money coming in — Income → Gift.', es: "Dinero que entra — Ingresos → Dinero de regalo.", fr: "Argent qui rentre — Revenus → Argent offert." } },
  { words: ['возврат денег', 'кэшбек', 'вернули деньги'], wordsEs: ["reembolso", "devolución", "cashback"], wordsFr: ["remboursement", "cashback"], wordsEn: ['refund', 'cashback', 'reimbursement'], group: 'income', key: 'refund', explanation: { ru: 'Поступление денег — Доход → Возврат/кэшбек.', en: 'Money coming in — Income → Refund/cashback.', es: "Dinero que entra — Ingresos → Reembolso.", fr: "Argent qui rentre — Revenus → Remboursement." } },
]

// Returns ranked suggestions [{group,key,sub,label,explanation,score}] for a free-text query.
// `limit` caps the result count (used for the old dropdown-style list); pass
// Infinity to get every match — used by the always-visible category grid to
// decide which buttons stay highlighted vs. dim while the user types.
export function suggestCategories(query, lang = 'ru', limit = 5) {
  const q = query.trim().toLowerCase()
  if (!q) return []
  const results = []

  for (const rule of KEYWORD_RULES) {
    const allWords = [...rule.words, ...(rule.wordsEn || []), ...(rule.wordsEs || []), ...(rule.wordsFr || [])]
    for (const w of allWords) {
      if (q.includes(w) || w.includes(q)) {
        const cat = findCategory(rule.group, rule.key)
        const score = q === w ? 3 : q.includes(w) ? 2 : 1
        results.push({
          group: rule.group,
          key: rule.key,
          sub: rule.sub || null,
          label: pickLang(cat?.label, lang) || rule.key,
          groupLabel: pickLang(GROUP_LABELS[rule.group], lang),
          explanation: pickLang(rule.explanation, lang),
          score,
        })
      }
    }
  }

  // Also match directly against category / subcategory labels.
  for (const c of flatCategories(lang)) {
    if (c.label.toLowerCase().includes(q)) {
      results.push({ group: c.group, key: c.key, sub: null, label: c.label, groupLabel: pickLang(GROUP_LABELS[c.group], lang), explanation: null, score: 2 })
    }
    for (const s of c.subs) {
      const subText = pickLang(s.label, lang)
      if (subText.toLowerCase().includes(q)) {
        results.push({ group: c.group, key: c.key, sub: s.key, label: c.label, groupLabel: pickLang(GROUP_LABELS[c.group], lang), explanation: pickLang(s.hint, lang), score: 2 })
      }
    }
  }

  const seen = new Set()
  const deduped = []
  for (const r of results.sort((a, b) => b.score - a.score)) {
    const id = `${r.group}:${r.key}:${r.sub || ''}`
    if (!seen.has(id)) {
      seen.add(id)
      deduped.push(r)
    }
  }
  return deduped.slice(0, limit)
}
