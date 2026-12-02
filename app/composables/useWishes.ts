import { isCurrency, type CurrencyCode } from './useRates'
export type { CurrencyCode as Currency } from './useRates'

export interface Wish {
  id: string
  name: string
  /** In the item's own currency; use priceThb() for totals */
  price: number
  currency: CurrencyCode
  /** Official brand store / site */
  link: string
  /** Other shops (Shopee, Lazada, …) */
  shops: string[]
  note: string
  /** Product picture: a small data URL (see utils/image), or a picture's web address, or '' */
  image: string
  /** Category id, '' when uncategorized */
  cat: string
  /** When/why to buy: a Tag id, or '' */
  when: string
  /** No longer shown; kept because the sheet still has the column */
  star: boolean
  /** Every price seen for this item (in its own currency), oldest first */
  prices: PricePoint[]
  /**
   * What the things under it are: 'set' = parts bought together (a PC build), its price is their sum;
   * 'pick' = options, only one will be bought. '' = a single item (older sets are told by having no price).
   */
  kind: WishKind
  /** Id of the main item this one is bought together with (e.g. a pencil for an iPad), or '' */
  parent: string
  done: boolean
  created: number
  /** Last edit (ms); the Google Sheet sync keeps whichever copy changed last */
  updatedAt: number
}

export type WishKind = '' | 'set' | 'pick'

export interface PricePoint {
  price: number
  /** When it was seen (ms) */
  at: number
}

/** Keep the price log from growing without end. */
const MAX_PRICES = 60

/** The cheapest price ever logged, when it's below the current one. */
export function lowestSeen(w: Pick<Wish, 'price' | 'prices'>): PricePoint | null {
  const low = w.prices.reduce<PricePoint | null>((m, p) => (p.price > 0 && (!m || p.price < m.price) ? p : m), null)
  return low && low.price < w.price ? low : null
}

export interface Category {
  id: string
  name: string
  color: CategoryColor
  updatedAt: number
}

/** A deleted item and the accessories it had, kept so the delete can be undone */
export interface Removed {
  wish: Wish
  /** Items that hung on it and were let go as items of their own */
  children: string[]
  /** Items deleted along with it (the parts of a set, the options of a pick) */
  inside?: Wish[]
}

/** A deletion still to be sent to the Google Sheet */
export interface Tombstone {
  kind: 'wish' | 'category' | 'tag'
  id: string
  updatedAt: number
}

/** Category filter value meaning "items without a category" */
export const NO_CATEGORY = '__none'

// Apple system colors; mid tones that read on both light and dark backgrounds.
export const CATEGORY_COLORS = {
  blue: '#0a84ff',
  green: '#30c254',
  orange: '#ff9500',
  red: '#ff453a',
  purple: '#bf5af2',
  pink: '#ff375f',
  teal: '#40b8d0',
  indigo: '#5e5ce6',
  yellow: '#ffc400',
  brown: '#ac8e68',
} as const
export type CategoryColor = keyof typeof CATEGORY_COLORS
const COLOR_KEYS = Object.keys(CATEGORY_COLORS) as CategoryColor[]

/** A "when to buy" tag (รอของเดิมพัง, รอเงินเดือนออก, …). Its order is the "ต้องซื้อก่อน" sort order. */
export interface Tag {
  id: string
  label: string
  color: string
  updatedAt: number
}

/**
 * Tags every device starts with (once); they can be deleted like any other.
 * updatedAt 1 so a deletion made on another device always wins over a fresh start.
 */
const STARTER_TAGS: Tag[] = [
  { id: 'broken', label: 'รอของเดิมพัง', color: '#ac8e68', updatedAt: 1 },
  { id: 'later', label: 'ซื้อทีหลังได้', color: '#8e8e93', updatedAt: 1 },
]
export const TAG_COLOR = '#5e5ce6'
/** Presets from older versions, now gone: "now" (ซื้อเลย) and "sale" (รอลดราคา). */
const REMOVED_WHEN = ['now', 'sale']
/** A tag made from the user's own words gets an id from that text, so every device agrees on it. */
export const tagIdFor = (label: string) => 't:' + label.trim().slice(0, 40)
const tagLabelFor = (id: string) => id.startsWith('t:') ? id.slice(2) : STARTER_TAGS.find(t => t.id === id)?.label ?? id

const KEY = 'wishlist:v1'
const CAT_KEY = 'wishlist:categories:v1'
const TAG_KEY = 'wishlist:tags:v1'
const TOMB_KEY = 'wishlist:tombstones:v1'

/** `when` as a tag id: starter ids stay, older free text becomes that text's tag id. */
function cleanWhen(raw: unknown): string {
  if (typeof raw !== 'string') return ''
  const v = raw.trim()
  if (!v || REMOVED_WHEN.includes(v)) return ''
  if (v.startsWith('t:') || STARTER_TAGS.some(t => t.id === v)) return v.slice(0, 42)
  return tagIdFor(v)
}

function cleanTag(raw: any): Tag | null {
  if (!raw || typeof raw.id !== 'string' || !raw.id) return null
  return {
    id: raw.id,
    label: String(raw.label || tagLabelFor(raw.id)).slice(0, 40),
    color: typeof raw.color === 'string' && /^#[0-9a-f]{6}$/i.test(raw.color) ? raw.color : TAG_COLOR,
    updatedAt: Number(raw.updatedAt) || 0,
  }
}

const isUrl = (s: unknown): s is string => typeof s === 'string' && /^https?:\/\//i.test(s)
export const newId = (prefix: string) => prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)

function cleanWish(raw: any): Wish | null {
  if (!raw || typeof raw.id !== 'string') return null
  // Starter examples from earlier versions are dropped.
  if (raw.example) return null
  return {
    id: raw.id,
    name: String(raw.name || 'ไม่มีชื่อ'),
    price: Number(raw.price) || 0,
    currency: isCurrency(raw.currency) ? raw.currency : 'THB',
    link: isUrl(raw.link) ? raw.link : '',
    shops: Array.isArray(raw.shops) ? raw.shops.filter(isUrl) : [],
    note: String(raw.note || ''),
    image: isImageValue(raw.image) ? raw.image : '',
    kind: raw.kind === 'set' || raw.kind === 'pick' ? raw.kind : '',
    cat: typeof raw.cat === 'string' ? raw.cat : '',
    when: cleanWhen(raw.when),
    star: !!raw.star,
    prices: cleanPrices(raw.prices),
    parent: typeof raw.parent === 'string' && raw.parent !== raw.id ? raw.parent : '',
    done: !!raw.done,
    created: Number(raw.created) || 0,
    updatedAt: Number(raw.updatedAt) || Number(raw.created) || 0,
  }
}

/** Accepts an array, or the JSON text the sheet stores it as. */
function cleanPrices(raw: unknown): PricePoint[] {
  let list = raw
  if (typeof list === 'string') {
    try { list = JSON.parse(list || '[]') }
    catch { list = [] }
  }
  if (!Array.isArray(list)) return []
  return list
    .map(p => ({ price: Number(p?.price) || 0, at: Number(p?.at) || 0 }))
    .filter(p => p.price > 0 && p.at > 0)
    .sort((a, b) => a.at - b.at)
    .slice(-MAX_PRICES)
}

function cleanCategory(raw: any): Category | null {
  if (!raw || typeof raw.id !== 'string' || !raw.name) return null
  return { id: raw.id, name: String(raw.name), color: COLOR_KEYS.includes(raw.color) ? raw.color : 'blue', updatedAt: Number(raw.updatedAt) || 0 }
}

function read<T>(key: string, clean: (raw: any) => T | null, fallback: () => T[]): T[] {
  try {
    const text = localStorage.getItem(key)
    if (text === null) return fallback()
    const parsed = JSON.parse(text)
    return Array.isArray(parsed) ? parsed.map(clean).filter((x): x is T => !!x) : []
  }
  catch {
    return []
  }
}

function persist(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)) }
  catch { /* storage full or blocked: keep working in memory */ }
}

function createStore() {
  const items = ref<Wish[]>(read(KEY, cleanWish, () => []))
  const categories = ref<Category[]>(read(CAT_KEY, cleanCategory, () => []))
  // First run on this device: start with the starter tags.
  const tags = ref<Tag[]>(read(TAG_KEY, cleanTag, () => STARTER_TAGS.map(t => ({ ...t }))))

  const tombstones = ref<Tombstone[]>(read(TOMB_KEY, t => (t?.id && t?.kind ? t as Tombstone : null), () => []))

  /** Items can point at a tag this device hasn't heard of yet (older free text, another device): add it. */
  function ensureTags() {
    const known = new Set(tags.value.map(t => t.id))
    const buried = new Set(tombstones.value.filter(t => t.kind === 'tag').map(t => t.id))
    for (const w of items.value) {
      if (w.when && !known.has(w.when) && !buried.has(w.when)) {
        tags.value.push({ id: w.when, label: tagLabelFor(w.when), color: STARTER_TAGS.find(t => t.id === w.when)?.color ?? TAG_COLOR, updatedAt: 1 })
        known.add(w.when)
      }
    }
  }
  ensureTags()

  watch(items, v => persist(KEY, v), { deep: true })
  watch(categories, v => persist(CAT_KEY, v), { deep: true })
  watch(tags, v => persist(TAG_KEY, v), { deep: true })
  watch(tombstones, v => persist(TOMB_KEY, v), { deep: true })

  // Every edit made here (not ones coming back from the sheet) tells the sync to send.
  const changed = () => onLocalChange()
  function bury(kind: Tombstone['kind'], id: string) {
    tombstones.value = [...tombstones.value.filter(t => t.id !== id), { kind, id, updatedAt: Date.now() }]
  }

  function upsert(w: Wish) {
    const now = Date.now()
    // A new price (or the first one) goes into the item's price log.
    let prices = w.prices
    const last = prices.at(-1)
    if (w.price > 0 && last?.price !== w.price) prices = [...prices, { price: w.price, at: now }].slice(-MAX_PRICES)
    const stamped = { ...w, prices, updatedAt: now }
    const i = items.value.findIndex(x => x.id === w.id)
    if (i >= 0) items.value[i] = stamped
    else items.value.push(stamped)
    changed()
  }
  /**
   * Delete an item; returns what restore() needs to undo it. With `withInside`, what hangs on it
   * goes too (a set or a pick is one thing); otherwise those stay as items of their own.
   */
  function remove(id: string, withInside = false): Removed | null {
    const gone = items.value.find(x => x.id === id)
    if (!gone) return null
    const copy = (w: Wish) => ({ ...w, shops: [...w.shops], prices: w.prices.map(p => ({ ...p })) })
    if (withInside) {
      const inside = items.value.filter(x => x.parent === id)
      items.value = items.value.filter(x => x.id !== id && x.parent !== id)
      bury('wish', id)
      for (const k of inside) bury('wish', k.id)
      changed()
      return { wish: copy(gone), children: [], inside: inside.map(copy) }
    }
    items.value = items.value.filter(x => x.id !== id)
    bury('wish', id)
    // Things bought together with it stay, as items of their own.
    const now = Date.now()
    const children: string[] = []
    for (const w of items.value) {
      if (w.parent === id) {
        w.parent = ''
        w.updatedAt = now
        children.push(w.id)
      }
    }
    changed()
    return { wish: { ...gone, shops: [...gone.shops], prices: gone.prices.map(p => ({ ...p })) }, children }
  }
  /** Undo a delete. A fresh updatedAt makes it win over the deletion, even if the sheet already has it. */
  function restore(r: Removed) {
    const now = Date.now()
    const back = new Set([r.wish.id, ...(r.inside ?? []).map(k => k.id)])
    tombstones.value = tombstones.value.filter(t => !(t.kind === 'wish' && back.has(t.id)))
    for (const w of [r.wish, ...(r.inside ?? [])]) if (!items.value.some(x => x.id === w.id)) items.value.push({ ...w, updatedAt: now })
    for (const w of items.value) {
      if (r.children.includes(w.id) && !w.parent) {
        w.parent = r.wish.id
        w.updatedAt = now
      }
    }
    changed()
  }
  function toggle(id: string) {
    const w = items.value.find(x => x.id === id)
    if (!w) return
    w.done = !w.done
    w.updatedAt = Date.now()
    changed()
  }

  /** Next color not yet used, so new categories look distinct. */
  function nextColor(): CategoryColor {
    const used = new Set(categories.value.map(c => c.color))
    return COLOR_KEYS.find(k => !used.has(k)) ?? COLOR_KEYS[categories.value.length % COLOR_KEYS.length]!
  }
  function addCategory(name: string, color: CategoryColor = nextColor()): Category {
    const c = { id: newId('c'), name: name.trim(), color, updatedAt: Date.now() }
    categories.value.push(c)
    changed()
    return c
  }
  function updateCategory(id: string, patch: Partial<Omit<Category, 'id' | 'updatedAt'>>) {
    const c = categories.value.find(x => x.id === id)
    if (!c) return
    Object.assign(c, patch, { updatedAt: Date.now() })
    changed()
  }
  /** Items in the category stay; they just become uncategorized. */
  function removeCategory(id: string) {
    categories.value = categories.value.filter(c => c.id !== id)
    bury('category', id)
    const now = Date.now()
    for (const w of items.value) {
      if (w.cat === id) {
        w.cat = ''
        w.updatedAt = now
      }
    }
    changed()
  }
  function categoryOf(w: Wish) {
    return w.cat ? categories.value.find(c => c.id === w.cat) : undefined
  }
  /** The main item `w` is bought with, if it still exists (one level only). */
  function parentOf(w: Wish) {
    return w.parent ? items.value.find(x => x.id === w.parent && !x.parent) : undefined
  }
  /** Items bought together with `id`, oldest first. */
  function childrenOf(id: string) {
    return items.value.filter(w => w.parent === id).sort((a, b) => a.created - b.created)
  }

  /** Add a tag from the user's own words (or return the existing one with the same text). */
  function addTag(label: string): Tag {
    const id = tagIdFor(label)
    const found = tags.value.find(t => t.id === id)
    if (found) return found
    const t = { id, label: label.trim().slice(0, 40), color: TAG_COLOR, updatedAt: Date.now() }
    tags.value.push(t)
    tombstones.value = tombstones.value.filter(x => !(x.kind === 'tag' && x.id === id))
    changed()
    return t
  }
  /** Delete a tag everywhere; items that had it just lose it. */
  function removeTag(id: string) {
    tags.value = tags.value.filter(t => t.id !== id)
    bury('tag', id)
    const now = Date.now()
    for (const w of items.value) {
      if (w.when === id) {
        w.when = ''
        w.updatedAt = now
      }
    }
    changed()
  }
  function tagOf(w: Wish) {
    return w.when ? tags.value.find(t => t.id === w.when) : undefined
  }
  /** "ต้องซื้อก่อน" order: tags in list order, then untagged. */
  function tagRank(w: Wish) {
    const i = w.when ? tags.value.findIndex(t => t.id === w.when) : -1
    return i >= 0 ? i : tags.value.length
  }

  /** What the sync sends: everything plus pending deletions. */
  function syncPayload() {
    const dead = (kind: Tombstone['kind']) =>
      tombstones.value.filter(t => t.kind === kind).map(t => ({ id: t.id, updatedAt: t.updatedAt, deleted: true }))
    return {
      tombstones: tombstones.value.map(t => ({ ...t })),
      wishes: [...items.value.map(w => ({ ...w, shops: [...w.shops], prices: w.prices.map(p => ({ ...p })) })), ...dead('wish')],
      categories: [...categories.value.map(c => ({ ...c })), ...dead('category')],
      tags: [...tags.value.map(t => ({ ...t })), ...dead('tag')],
    }
  }

  /** Merge what the sheet sent back; the copy with the later updatedAt wins. */
  function applyRemote(remote: { wishes: any[], categories: any[], tags?: any[] }, sentTombstones: Tombstone[]) {
    // A sheet script older than these columns drops them: keep this device's values.
    const wishes = remote.wishes ?? []
    sheetKeepsImages.value = !wishes.length || wishes.some(r => r && 'image' in r)
    const mine = new Map(items.value.map(w => [w.id, w]))
    for (const key of ['image', 'kind'] as const) {
      if (!wishes.length || wishes.some(r => r && key in r)) continue
      for (const r of wishes) {
        const v = r && mine.get(String(r.id))?.[key]
        if (v) r[key] = v
      }
    }
    items.value = mergeRemote(items.value, wishes, cleanWish)
    categories.value = mergeRemote(categories.value, remote.categories, cleanCategory)
    // An older sheet script doesn't know about tags yet: keep them, and keep their deletions queued.
    if (Array.isArray(remote.tags)) tags.value = mergeRemote(tags.value, remote.tags, cleanTag)
    ensureTags()
    // Deletions the sheet now has can be forgotten; ones made during the request stay queued.
    const sent = new Set(sentTombstones
      .filter(t => t.kind !== 'tag' || Array.isArray(remote.tags))
      .map(t => `${t.id}@${t.updatedAt}`))
    tombstones.value = tombstones.value.filter(t => !sent.has(`${t.id}@${t.updatedAt}`))
  }

  /** Forget this device's copy (after disconnecting from the sheet). */
  function clearLocal() {
    items.value = []
    categories.value = []
    tags.value = []
    tombstones.value = []
  }

  return {
    items, categories, tags, upsert, remove, restore, toggle,
    addCategory, updateCategory, removeCategory, categoryOf, parentOf, childrenOf, nextColor,
    addTag, removeTag, tagOf, tagRank,
    syncPayload, applyRemote, clearLocal,
  }
}

/** False when the Google Sheet's script is older than pictures and drops them */
export const sheetKeepsImages = ref(true)

function mergeRemote<T extends { id: string, updatedAt: number }>(local: T[], remote: any[], clean: (raw: any) => T | null): T[] {
  const byId = new Map(local.map(r => [r.id, r]))
  for (const raw of remote ?? []) {
    const id = String(raw?.id ?? '')
    if (!id) continue
    const mine = byId.get(id)
    if (mine && mine.updatedAt >= (Number(raw.updatedAt) || 0)) continue
    if (raw.deleted) byId.delete(id)
    else {
      const r = clean(raw)
      if (r) byId.set(id, r)
    }
  }
  return [...byId.values()]
}

let onLocalChange = () => {}
/** The sync registers here to hear about edits made on this device. */
export function setLocalChangeListener(fn: () => void) {
  onLocalChange = fn
}

let store: ReturnType<typeof createStore> | undefined

/** One shared store for the whole app (client-only; persisted to localStorage). */
export function useWishes() {
  // Detached scope so the persistence watchers live as long as the app, not the first caller.
  store ??= effectScope(true).run(createStore)!
  return store
}

export const baht = (n: number) => '฿' + Math.round(n || 0).toLocaleString('th-TH')

export function hostOf(u: string) {
  try { return new URL(u).hostname.replace(/^www\./, '') }
  catch { return 'ลิงก์' }
}

// Friendly names for shops people commonly link to; anything else shows its domain.
const SHOP_NAMES: [RegExp, string][] = [
  [/(^|\.)shopee\./, 'Shopee'],
  [/(^|\.)lazada\./, 'Lazada'],
  [/(^|\.)tiktok\.com$/, 'TikTok Shop'],
  [/(^|\.)amazon\./, 'Amazon'],
  [/(^|\.)aliexpress\./, 'AliExpress'],
  [/(^|\.)jib\.co\.th$/, 'JIB'],
  [/(^|\.)advice\.co\.th$/, 'Advice'],
  [/(^|\.)bnn\.in\.th$/, 'BaNANA'],
  [/(^|\.)powerbuy\.co\.th$/, 'Power Buy'],
  [/(^|\.)central\.co\.th$/, 'Central'],
  [/(^|\.)bigc\.co\.th$/, 'Big C'],
  [/(^|\.)ikea\.com$/, 'IKEA'],
  [/(^|\.)apple\.com$/, 'Apple'],
]

export function shopName(u: string) {
  const host = hostOf(u)
  return SHOP_NAMES.find(([re]) => re.test(host))?.[1] ?? host
}

/** '' for empty, null for unusable, otherwise a full http(s) URL */
export function normUrl(v: string): string | null {
  v = v.trim()
  if (!v) return ''
  if (!/^https?:\/\//i.test(v)) v = 'https://' + v
  try { new URL(v); return v }
  catch { return null }
}
