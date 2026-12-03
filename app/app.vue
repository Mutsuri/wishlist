<script setup lang="ts">
import type { Wish } from '~/composables/useWishes'
import type { KidDraft } from '~/components/WishForm.vue'

const { items, categories, upsert, remove, restore, toggle, categoryOf, parentOf, childrenOf, tags, tagOf } = useWishes()
const { rates } = useRates()
/** Baht value for sorting; a foreign price with no rate yet counts as 0 */
const thb = (w: Wish) => priceThb(w, rates.value) ?? 0

/** '' = all, NO_CATEGORY = uncategorized, otherwise a category id */
const catFilter = ref('')
try { catFilter.value = localStorage.getItem('wishlist:view-cat') ?? '' }
catch { /* ignore */ }
watch(catFilter, (v) => { try { localStorage.setItem('wishlist:view-cat', v) } catch { /* ignore */ } })
const currentCat = computed(() => categories.value.find(c => c.id === catFilter.value))
// A deleted category falls back to showing everything.
watchEffect(() => {
  if (catFilter.value && catFilter.value !== NO_CATEGORY && !currentCat.value) catFilter.value = ''
})
const hasUncategorized = computed(() => items.value.some(w => !categoryOf(w)))
/** Items in the selected category */
const scoped = computed(() => {
  if (!catFilter.value) return items.value
  if (catFilter.value === NO_CATEGORY) return items.value.filter(w => !w.cat)
  return items.value.filter(w => w.cat === catFilter.value)
})

type Filter = 'want' | 'done'
type Sort = 'new' | 'cheap' | 'pricey'
type GroupBy = 'when' | 'cat' | 'none'
const filter = ref<Filter>('want')
const sort = ref<Sort>('new')
const groupBy = ref<GroupBy>('when')
try {
  const saved = localStorage.getItem('wishlist:group-by')
  if (saved === 'when' || saved === 'cat' || saved === 'none') groupBy.value = saved
}
catch { /* ignore */ }
watch(groupBy, (v) => { try { localStorage.setItem('wishlist:group-by', v) } catch { /* ignore */ } })
const filterOptions: { value: Filter, label: string }[] = [
  { value: 'want', label: 'อยากได้' },
  { value: 'done', label: 'ได้แล้ว' },
]
const sortOptions: { value: Sort, label: string }[] = [
  { value: 'new', label: 'เพิ่มล่าสุด' },
  { value: 'cheap', label: 'ราคาถูกก่อน' },
  { value: 'pricey', label: 'ราคาแพงก่อน' },
]
const groupOptions: { value: GroupBy, label: string }[] = [
  { value: 'when', label: 'แผนซื้อ' },
  { value: 'cat', label: 'หมวด' },
  { value: 'none', label: 'ไม่แบ่งกลุ่ม' },
]

// The form opens in a modal: centered dialog on PC, bottom sheet on phones.
const modalOpen = ref(false)
const editing = ref<Wish | null>(null)
const formKey = ref(0)
const modalForm = ref<{ focus: () => void }>()
const catsOpen = ref(false)
const catManager = ref<{ focus: () => void }>()


// Search: name, note, shops, category, tag; a card also matches through what's bought with it.
const query = ref('')
const searchEl = ref<HTMLInputElement>()
const words = computed(() => query.value.trim().toLowerCase().split(/\s+/).filter(Boolean))
function textOf(w: Wish) {
  return [w.name, w.note, categoryOf(w)?.name, tagOf(w)?.label, ...w.shops.map(shopName), w.link ? 'official' : '']
    .filter(Boolean).join(' ').toLowerCase()
}
const matches = (w: Wish) => {
  if (!words.value.length) return true
  const text = [textOf(w), ...childrenOf(w.id).map(textOf)].join(' ')
  return words.value.every(q => text.includes(q))
}

const view = computed(() => {
  // Accessories show on their main item's tag, not as tags of their own.
  // A search looks through both tabs.
  const list = scoped.value.filter(i => !parentOf(i) && (words.value.length > 0 || i.done === (filter.value === 'done')) && matches(i))
  const cmp: Record<Sort, (a: Wish, b: Wish) => number> = {
    new: (a, b) => b.created - a.created,
    cheap: (a, b) => thb(a) - thb(b),
    pricey: (a, b) => thb(b) - thb(a),
  }
  return [...list].sort((a, b) => (Number(a.done) - Number(b.done)) || cmp[sort.value](a, b))
})

// The shelf: one row of product cards per plan (or per category). "Not planned yet" comes first:
// new things land there, and a card is dragged from there into a plan.
interface Group { id: string, name: string, color: string, list: Wish[] }
const dragId = ref('')
/** What's already bought has no plan left to sort it by, so that tab is one plain grid. */
const boardBy = computed<GroupBy>(() => filter.value === 'done' && !words.value.length ? 'none' : groupBy.value)
const groups = computed<Group[]>(() => {
  const list = view.value
  if (boardBy.value === 'none') return [{ id: '', name: '', color: '', list }]
  const all = boardBy.value === 'when'
    ? [
        { id: '', name: 'ยังไม่ได้วางแผน', color: '', list: list.filter(w => !tagOf(w)) },
        ...tags.value.map(t => ({ id: t.id, name: t.label, color: t.color, list: list.filter(w => tagOf(w)?.id === t.id) })),
      ]
    : [
        ...categories.value.map(c => ({ id: c.id, name: c.name, color: CATEGORY_COLORS[c.color] as string, list: list.filter(w => w.cat === c.id) })),
        { id: '', name: 'ไม่มีหมวด', color: '', list: list.filter(w => !categoryOf(w)) },
      ]
  // Empty ones only show up as drop targets while a card is being dragged.
  return all.filter(g => g.list.length || (dragId.value && !words.value.length))
})
const hasResults = computed(() => view.value.length > 0)

// Dragging a card onto another section changes its plan (or category); the toast can undo it.
const overLane = ref<string | null>(null)
function dropOn(laneId: string) {
  const w = items.value.find(x => x.id === dragId.value)
  dragId.value = ''
  overLane.value = null
  if (!w || boardBy.value === 'none') return
  const byWhen = boardBy.value === 'when'
  const before = byWhen ? (tagOf(w)?.id ?? '') : (categoryOf(w)?.id ?? '')
  if (before === laneId) return
  const move = (to: string) => {
    const cur = items.value.find(x => x.id === w.id)
    if (!cur) return
    if (byWhen) upsert({ ...cur, when: to })
    else {
      upsert({ ...cur, cat: to })
      // What hangs on it keeps following its category.
      for (const k of childrenOf(cur.id)) upsert({ ...k, cat: to })
    }
  }
  move(laneId)
  const lane = groups.value.find(g => g.id === laneId)?.name
  showToast({ text: `ย้าย “${w.name}” ไปช่อง “${lane ?? ''}” แล้ว`, label: 'เลิกทำ', undo: true, run: () => move(before) })
}

// Each card is as tall as what's on it; cards are dealt into columns, each to the shortest so far,
// so the ones below move up into the gaps.
const columnCount = ref(2)
function measure() {
  const room = innerWidth >= 1024 ? innerWidth - 264 - 64 : innerWidth - 32
  columnCount.value = innerWidth < 640 ? 2 : Math.max(2, Math.floor((room + 16) / (230 + 16)))
}
onMounted(() => { measure(); window.addEventListener('resize', measure) })
onBeforeUnmount(() => window.removeEventListener('resize', measure))
/** Rough card height in px, only used to balance the columns */
function cardHeight(w: Wish) {
  const kids = childrenOf(w.id)
  // A set or a pick is a closed notebook: its cover, one line of what's inside, the pages under it.
  const group = kids.length > 0 && (w.kind === 'pick' || w.kind === 'set' || (!w.kind && !w.price))
  const foreign = w.currency !== 'THB' && w.price > 0
  if (group) return (w.image || kids.some(k => k.image) ? 200 : 105) + 130 + Math.min(kids.length, 6) * 5 + (w.name.length > 22 ? 22 : 0) + (w.note ? 22 : 0) + (w.when && groupBy.value !== 'when' ? 20 : 0)
  return (w.image ? 200 : 105) + 110 + (w.name.length > 22 ? 22 : 0) + (w.note ? 22 : 0) + (foreign || lowestSeen(w) ? 18 : 0)
    + (w.link || w.shops.length ? 32 : 0) + (w.when && groupBy.value !== 'when' ? 20 : 0) + (kids.length ? 22 + kids.length * 40 + 30 : 0)
}
function columnsOf(list: Wish[]) {
  const cols = Array.from({ length: columnCount.value }, () => ({ height: 0, list: [] as Wish[] }))
  for (const w of list) {
    const col = cols.reduce((m, c) => (c.height < m.height ? c : m))
    col.list.push(w)
    col.height += cardHeight(w) + 16
  }
  return cols.map(c => c.list)
}

/** A picture dropped straight onto a card */
function setImage(w: Wish, image: string) {
  const cur = items.value.find(x => x.id === w.id)
  if (cur) upsert({ ...cur, image })
}
const viewTitle = computed(() => words.value.length ? `ค้นหา “${query.value.trim()}”` : filter.value === 'done' ? 'ได้แล้ว' : 'อยากได้')
const catLabel = computed(() => currentCat.value?.name ?? (catFilter.value === NO_CATEGORY ? 'ไม่มีหมวด' : 'ทุกหมวด'))

/** The set or pick that's opened, showing what's inside */
const openGroupId = ref('')
const openGroup = computed(() => openGroupId.value ? items.value.find(w => w.id === openGroupId.value) : undefined)
watch(openGroup, g => { if (!g) openGroupId.value = '' })

/** What a new item starts with: typed name, main item, or the section it's added from */
const preset = ref<{ name?: string, parent?: string, cat?: string, when?: string }>({})
async function openForm(w: Wish | null, start: typeof preset.value = {}) {
  editing.value = w ? { ...w, shops: [...w.shops] } : null
  preset.value = w ? {} : start
  formKey.value++
  modalOpen.value = true
  await nextTick()
  // Phones would pop the keyboard over the sheet animation; let them tap a field.
  if (window.matchMedia('(min-width: 1024px)').matches) modalForm.value?.focus()
}
function onSave(w: Wish, kids: KidDraft[] = []) {
  upsert(w)
  // Things typed in under it: new ones become items hung on it, existing ones take the edits.
  const now = Date.now()
  // The product a single item was before it became a set goes ahead of the parts it already had
  const first = Math.min(now, ...childrenOf(w.id).map(k => k.created))
  kids.forEach((k, i) => {
    const price = Number(k.price) || 0
    const old = k.id ? items.value.find(x => x.id === k.id) : undefined
    if (old) {
      if (k.unlink) upsert({ ...old, parent: '' })
      // One pulled in from the list joins this group, with its category; its own plan gives way to the group's.
      else if (k.adopt || old.name !== k.name || old.price !== price || old.link !== k.link || old.image !== k.image || old.shops.join() !== k.shops.join()) upsert({ ...old, name: k.name || old.name, price, link: k.link, shops: k.shops, image: k.image, ...(k.adopt ? { parent: w.id, cat: w.cat, when: '' } : {}) })
    }
    else if (!k.unlink && k.name) {
      upsert({
        id: newId('w'), name: k.name, price, currency: w.currency, link: k.link, shops: k.shops, note: '', image: k.image, kind: '',
        cat: w.cat, when: '', star: false, prices: [], parent: w.id, done: false, created: k.lead ? first - 1 : now + i + 1, updatedAt: now,
      })
    }
  })
  closeForm()
}
function closeForm() {
  editing.value = null
  modalOpen.value = false
}
/** Written down by name only; details can be added from the toast. */
// Deleting or ticking off happens right away; the toast can take it back for a few seconds.
interface Toast { text: string, note?: string, label: string, run: () => void, undo?: boolean }
const toast = ref<Toast | null>(null)
let toastTimer: ReturnType<typeof setTimeout> | undefined
function showToast(t: Toast) {
  toast.value = t
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => { toast.value = null }, 6000)
}
function runToast() {
  const t = toast.value
  toast.value = null
  clearTimeout(toastTimer)
  t?.run()
}
function onRemove(id: string) {
  const w = items.value.find(x => x.id === id)
  if (!w) return
  // A set or a pick is one thing: deleting it deletes what's in it. Older accessories of a single
  // item stay, as items of their own.
  const group = childrenOf(id).length > 0 && (w.kind === 'set' || w.kind === 'pick' || (!w.kind && !w.price))
  if (editing.value && (editing.value.id === id || (group && editing.value.parent === id))) closeForm()
  const removed = remove(id, group)
  if (!removed) return
  const kids = removed.children.length
  const inside = removed.inside?.length ?? 0
  showToast({
    text: `ลบ “${removed.wish.name}” แล้ว`,
    note: inside ? `รวมของข้างใน ${inside} ชิ้น` : kids ? `ของที่ซื้อคู่ ${kids} ชิ้นแยกออกมา` : undefined,
    label: 'เลิกทำ', undo: true, run: () => restore(removed),
  })
}
function onToggle(w: Wish) {
  const { id } = w
  const done = !w.done
  // An option of a "pick one": buying it settles the choice, so the choice is done and any other
  // option ticked before is unticked; unticking the bought one reopens the choice.
  const choice = w.parent ? items.value.find(x => x.id === w.parent && x.kind === 'pick') : undefined
  const flips = [id]
  if (choice) {
    if (done) flips.push(...childrenOf(choice.id).filter(k => k.id !== id && k.done).map(k => k.id))
    if (choice.done !== done) flips.push(choice.id)
  }
  const before = new Map(flips.map(f => [f, items.value.find(x => x.id === f)?.done]))
  for (const f of flips) toggle(f)
  showToast({
    text: choice && done ? `เลือก “${w.name}” แล้ว` : done ? `ได้ “${w.name}” แล้ว` : `ย้าย “${w.name}” กลับไปอยากได้แล้ว`,
    label: 'เลิกทำ', undo: true,
    run: () => { for (const [f, was] of before) if (items.value.find(x => x.id === f)?.done === !was) toggle(f) },
  })
}
async function openCats() {
  catsOpen.value = true
  await nextTick()
  // With none yet, start typing the first one right away.
  if (!categories.value.length) catManager.value?.focus()
}

const { sync, connected } = useSync()
const syncOpen = ref(false)
const syncPanel = ref<{ focus: () => void }>()
const syncLabel = computed(() => ({ off: 'ยังไม่ได้เชื่อมต่อ', idle: 'บันทึกแล้ว', syncing: 'กำลังบันทึก…', error: 'บันทึกไม่สำเร็จ' })[sync.status])
const syncDot = computed(() => ({ off: 'bg-sub/40', idle: 'bg-green', syncing: 'bg-accent animate-pulse', error: 'bg-red' })[sync.status])
async function openSync() {
  syncOpen.value = true
  await nextTick()
  if (sync.status === 'off') syncPanel.value?.focus()
}

watch([modalOpen, catsOpen, syncOpen, openGroup], ([a, b, c, d]) => { document.documentElement.style.overflow = a || b || c || d ? 'hidden' : '' })
const onKey = (e: KeyboardEvent) => {
  // "/" or Ctrl/⌘+K jumps to search (not while typing somewhere or with a sheet open)
  const typing = e.target instanceof HTMLElement && e.target.closest('input, textarea, [contenteditable]')
  const sheetOpen = modalOpen.value || catsOpen.value || syncOpen.value || !!openGroup.value
  if (connected.value && !sheetOpen && ((e.key === 'k' && (e.metaKey || e.ctrlKey)) || (e.key === '/' && !typing))) {
    e.preventDefault()
    searchEl.value?.focus()
    searchEl.value?.select()
    return
  }
  if (connected.value && !sheetOpen && !typing && !e.metaKey && !e.ctrlKey && !e.altKey && e.key.toLowerCase() === 'n') {
    e.preventDefault()
    openForm(null)
    return
  }
  if ((e.metaKey || e.ctrlKey) && e.key === 'z' && toast.value?.undo && !typing) {
    e.preventDefault()
    runToast()
    return
  }
  if (e.key !== 'Escape') return
  if (modalOpen.value) closeForm()
  else if (openGroup.value) openGroupId.value = ''
  else if (catsOpen.value) catsOpen.value = false
  else if (syncOpen.value) syncOpen.value = false
}
onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
</script>

<template>
  <div class="min-h-dvh bg-bg font-sans text-ink">
    <ConnectScreen v-if="!connected" class="px-4 pt-10" />
    <template v-else>
    <!-- PC: everything that picks what's on the board sits in one column on the left -->
    <aside class="fixed top-3 bottom-3 left-3 z-30 hidden w-[252px] flex-col gap-6 rounded-[28px] border border-line bg-card px-4 pt-5 pb-4 shadow-[0_1px_2px_rgb(0_0_0/0.04),0_16px_40px_-24px_var(--color-shadow)] lg:flex">
      <span class="flex items-center gap-2.5 px-2 font-display text-[20px] font-bold">
        <!-- A hang tag, like every wish on the board -->
        <svg viewBox="0 0 32 32" class="size-8" aria-hidden="true">
          <path d="M11 5h15a2.5 2.5 0 0 1 2.5 2.5v17A2.5 2.5 0 0 1 26 27H11l-7.5-7.5v-7z" class="fill-accent" />
          <circle cx="11" cy="16" r="2.6" class="fill-on-accent" />
          <path d="M17 13h7M17 19h4.5" class="fill-none stroke-on-accent stroke-2" stroke-linecap="round" />
        </svg>
        Wishbook
      </span>

      <button type="button" class="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-accent text-[15px] font-semibold text-on-accent transition hover:brightness-105 active:scale-[0.98]" @click="openForm(null)">
        <svg viewBox="0 0 16 16" class="size-4 fill-none stroke-current stroke-2" aria-hidden="true"><path d="M8 3v10M3 8h10" stroke-linecap="round" /></svg>
        เพิ่มของ
      </button>

      <nav aria-label="แสดง" class="flex flex-col gap-0.5">
        <button type="button" :aria-pressed="filter === 'want'" class="flex min-h-10 w-full items-center gap-3 rounded-xl px-3 text-left text-[15px] font-medium transition " :class="filter === 'want' ? 'bg-ink text-bg' : 'text-ink/80 hover:bg-fill hover:text-ink'" @click="filter = 'want'">
          <svg viewBox="0 0 20 20" class="size-[18px] fill-none stroke-current stroke-[1.7]" aria-hidden="true"><path d="M7 4h9a1.5 1.5 0 0 1 1.5 1.5v9A1.5 1.5 0 0 1 16 16H7l-4.5-4.5v-3z" stroke-linejoin="round" /><circle cx="7.2" cy="10" r="1.3" /></svg>
          อยากได้
        </button>
        <button type="button" :aria-pressed="filter === 'done'" class="flex min-h-10 w-full items-center gap-3 rounded-xl px-3 text-left text-[15px] font-medium transition " :class="filter === 'done' ? 'bg-ink text-bg' : 'text-ink/80 hover:bg-fill hover:text-ink'" @click="filter = 'done'">
          <svg viewBox="0 0 20 20" class="size-[18px] fill-none stroke-current stroke-[1.7]" aria-hidden="true"><circle cx="10" cy="10" r="7" /><path d="M6.8 10.2l2.2 2.2 4.2-4.6" stroke-linecap="round" stroke-linejoin="round" /></svg>
          ได้แล้ว
        </button>
      </nav>

      <nav aria-label="หมวด" class="flex min-h-0 flex-col gap-0.5">
        <div class="flex items-center justify-between px-3 pb-1">
          <p class="text-[13px] font-semibold tracking-wide text-sub">หมวด</p>
          <button type="button" class="-mr-2 min-h-8 rounded-lg px-2 text-[13px] font-medium text-link hover:bg-link/10" @click="openCats">{{ categories.length ? 'จัดการ' : '+ สร้าง' }}</button>
        </div>
        <div class="flex min-h-0 flex-col gap-0.5 overflow-y-auto">
          <button type="button" :aria-pressed="catFilter === ''" class="flex min-h-10 w-full items-center gap-3 rounded-xl px-3 text-left text-[15px] font-medium transition " :class="catFilter === '' ? 'bg-ink text-bg' : 'text-ink/80 hover:bg-fill hover:text-ink'" @click="catFilter = ''">
            <span class="size-3.5 shrink-0 rounded-full border-[3px] border-current opacity-40" aria-hidden="true" />
            ทุกหมวด
          </button>
          <button v-for="c in categories" :key="c.id" type="button" :aria-pressed="catFilter === c.id" class="flex min-h-10 w-full items-center gap-3 rounded-xl px-3 text-left text-[15px] font-medium transition " :class="catFilter === c.id ? 'bg-ink text-bg' : 'text-ink/80 hover:bg-fill hover:text-ink'" @click="catFilter = c.id">
            <span class="size-3.5 shrink-0 rounded-full border-[3px]" :style="{ borderColor: CATEGORY_COLORS[c.color] }" aria-hidden="true" />
            <span class="min-w-0 truncate">{{ c.name }}</span>
          </button>
          <button v-if="hasUncategorized && categories.length" type="button" :aria-pressed="catFilter === NO_CATEGORY" class="flex min-h-10 w-full items-center gap-3 rounded-xl px-3 text-left text-[15px] font-medium transition " :class="catFilter === NO_CATEGORY ? 'bg-ink text-bg' : 'text-ink/80 hover:bg-fill hover:text-ink'" @click="catFilter = NO_CATEGORY">
            <span class="size-3.5 shrink-0 rounded-full border-[3px] border-dashed border-current opacity-50" aria-hidden="true" />
            ไม่มีหมวด
          </button>
        </div>
      </nav>

      <div class="mt-auto flex items-center gap-2 border-t border-line pt-3">
        <button type="button" class="flex min-h-10 min-w-0 flex-1 items-center gap-2.5 rounded-xl px-3 text-left text-[14px] text-sub transition hover:bg-fill hover:text-ink" :title="`${syncLabel} · กดเพื่อดูการเชื่อมต่อ`" @click="openSync">
          <span class="size-2.5 shrink-0 rounded-full" :class="syncDot" aria-hidden="true" />
          <span class="min-w-0 truncate">{{ syncLabel }}</span>
        </button>
        <ThemeToggle />
      </div>
    </aside>

    <!-- Phone: the same choices across the top -->
    <header class="flex h-16 items-center justify-between pt-[env(safe-area-inset-top)] pr-[max(16px,env(safe-area-inset-right))] pl-[max(16px,env(safe-area-inset-left))] lg:hidden">
      <span class="flex items-center gap-2 font-display text-[19px] font-bold">
        <svg viewBox="0 0 32 32" class="size-7" aria-hidden="true">
          <path d="M11 5h15a2.5 2.5 0 0 1 2.5 2.5v17A2.5 2.5 0 0 1 26 27H11l-7.5-7.5v-7z" class="fill-accent" />
          <circle cx="11" cy="16" r="2.6" class="fill-on-accent" />
        </svg>
        Wishbook
      </span>
      <div class="flex items-center gap-1">
        <button type="button" class="relative grid size-11 place-items-center rounded-full text-sub transition hover:bg-fill" :aria-label="`${syncLabel} · ดูการเชื่อมต่อ`" @click="openSync">
          <svg viewBox="0 0 24 24" class="size-5.5 fill-none stroke-current stroke-[1.7]" aria-hidden="true"><path d="M7 18.5h10.5a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.5 9.6 4.5 4.5 0 0 0 7 18.5z" stroke-linejoin="round" /></svg>
          <span class="absolute right-2 bottom-2.5 size-2.5 rounded-full ring-2 ring-bg" :class="syncDot" aria-hidden="true" />
        </button>
        <ThemeToggle />
      </div>
    </header>

    <main class="pr-[max(16px,env(safe-area-inset-right))] pb-[calc(7rem+env(safe-area-inset-bottom))] pl-[max(16px,env(safe-area-inset-left))] lg:pr-8 lg:pb-16 lg:pl-[calc(264px+2rem)]">
      <!-- What's showing, and how to narrow it -->
      <div class="z-20 flex flex-col gap-3 bg-bg/92 pt-2 pb-4 lg:sticky lg:top-0 lg:-mr-8 lg:-ml-8 lg:flex-row lg:items-center lg:gap-4 lg:px-8 lg:pt-5 lg:pb-4 lg:backdrop-blur-xl">
        <div class="min-w-0 lg:mr-auto">
          <h1 class="truncate font-display text-[26px] leading-tight font-bold lg:text-[28px]">{{ viewTitle }}</h1>
          <p class="text-[14px] text-sub">{{ catLabel }}</p>
        </div>
        <div class="flex items-center gap-2 lg:hidden">
          <SegmentedControl v-model="filter" :options="filterOptions" label="แสดง" class="!w-auto shrink-0" />
        </div>
        <CategoryBar v-model="catFilter" :categories="categories" :uncategorized="hasUncategorized" class="-mx-4 px-4 lg:hidden" @manage="openCats" />
        <div class="flex flex-wrap items-center gap-2">
          <label class="relative flex h-11 min-w-0 flex-1 basis-full items-center rounded-xl border border-line bg-card focus-within:border-link focus-within:ring-1 focus-within:ring-link sm:basis-0 lg:w-72 lg:flex-none lg:basis-auto">
            <svg viewBox="0 0 20 20" class="pointer-events-none absolute left-3.5 size-4 fill-none stroke-sub stroke-[1.8]" aria-hidden="true">
              <circle cx="8.5" cy="8.5" r="5.5" /><path d="M13 13l4 4" stroke-linecap="round" />
            </svg>
            <input
              id="wish-search"
              ref="searchEl"
              v-model="query"
              type="search"
              class="h-full min-w-0 flex-1 bg-transparent pr-10 pl-10 text-[15px] outline-none placeholder:text-sub [&::-webkit-search-cancel-button]:hidden"
              placeholder="ค้นหาชื่อ ร้าน หรือโน้ต"
              aria-label="ค้นหาของ"
              autocomplete="off"
              @keydown.esc.stop="query ? (query = '') : searchEl?.blur()"
            >
            <button v-if="query" type="button" class="absolute right-1 grid size-9 place-items-center rounded-lg text-sub hover:text-ink" aria-label="ล้างคำค้น" @click="query = ''; searchEl?.focus()">
              <svg viewBox="0 0 12 12" class="size-3 stroke-current stroke-2" aria-hidden="true"><path d="M2.5 2.5l7 7M9.5 2.5l-7 7" stroke-linecap="round" /></svg>
            </button>
            <kbd v-else class="pointer-events-none absolute right-3 hidden rounded border border-line px-1.5 text-[12px] text-sub lg:block">/</kbd>
          </label>
          <PopupMenu v-if="filter === 'want' || words.length" v-model="groupBy" :options="groupOptions" label="แบ่งตาม" />
          <PopupMenu v-model="sort" :options="sortOptions" label="เรียง" />
        </div>
      </div>

      <!-- Product cards, one shelf per plan; drag a card onto another shelf to move it -->
      <div v-if="hasResults || dragId" class="flex flex-col gap-9">
        <section
          v-for="g in groups"
          :key="g.id"
          :aria-label="g.name || viewTitle"
          class="-m-3 rounded-[30px] p-3 transition-colors"
          :class="overLane === g.id && dragId ? 'bg-accent/20 ring-2 ring-accent ring-inset' : ''"
          @dragover="dragId && boardBy !== 'none' && ($event.preventDefault(), overLane = g.id)"
          @drop.prevent="dropOn(g.id)"
        >
          <div v-if="boardBy !== 'none'" class="mb-3 flex min-h-10 items-center gap-2.5">
            <span v-if="g.color" class="size-3 shrink-0 rounded-full" :style="{ background: g.color }" aria-hidden="true" />
            <span v-else class="size-3 shrink-0 rounded-full border-2 border-dashed border-sub" aria-hidden="true" />
            <h2 class="min-w-0 truncate font-display text-[20px] font-bold">{{ g.name }}</h2>
            <span class="h-px flex-1 bg-line" aria-hidden="true" />
            <button
              type="button"
              class="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-full px-3 text-[14px] font-medium text-link transition hover:bg-link/10 active:scale-95"
              :aria-label="`เพิ่มของใน ${g.name}`"
              @click="openForm(null, boardBy === 'when' ? { when: g.id } : { cat: g.id })"
            >
              <svg viewBox="0 0 16 16" class="size-3.5 fill-none stroke-current stroke-2" aria-hidden="true"><path d="M8 3v10M3 8h10" stroke-linecap="round" /></svg>
              เพิ่ม
            </button>
          </div>
          <div class="grid items-start gap-3 lg:gap-4" :style="{ gridTemplateColumns: `repeat(${columnCount}, minmax(0, 1fr))` }">
          <ul v-for="(col, c) in columnsOf(g.list)" :key="c" class="flex min-w-0 flex-col gap-3 lg:gap-4">
            <WishTag
              v-for="w in col"
              :key="w.id"
              :draggable="boardBy !== 'none'"
              :class="dragId === w.id && 'opacity-40'"
              :wish="w"
              :category="categoryOf(w)"
              :show-when="boardBy !== 'when'"
              :children="childrenOf(w.id)"
              @dragstart="dragId = w.id"
              @dragend="dragId = ''; overLane = null"
              @toggle="onToggle(w)"
              @edit="openForm(w)"
              @open="openGroupId = w.id"
              @add-child="openForm(null, { parent: w.id })"
              @toggle-child="onToggle($event)"
              @edit-child="openForm($event)"
              @remove="onRemove(w.id)"
              @set-image="setImage(w, $event)"
            />
            <li v-if="!g.list.length && c === 0" class="grid aspect-[4/3] place-items-center rounded-[22px] border-2 border-dashed border-accent px-4 text-center text-[14px] font-medium text-sub">
              วางตรงนี้
            </li>
          </ul>
          </div>
        </section>
      </div>

      <div v-else class="max-w-2xl py-8">
        <template v-if="words.length">
          <p class="font-display text-[21px] font-bold">ไม่เจอ “{{ query.trim() }}”</p>
          <p class="mt-1 text-[16px] text-sub">{{ catFilter ? 'ลองดูทุกหมวด หรือใช้คำอื่น' : 'ลองคำอื่น หรือพิมพ์แค่บางส่วนของชื่อ' }}</p>
          <button type="button" class="mt-4 min-h-11 rounded-xl bg-fill px-5 text-[16px] font-medium transition hover:bg-line active:scale-95" @click="query = ''">ล้างคำค้น</button>
        </template>
        <template v-else>
          <p class="font-display text-[21px] font-bold">
            {{ filter === 'done' ? 'ยังไม่มีของที่ได้มา' : catFilter ? 'ยังไม่มีของในหมวดนี้' : 'สมุดยังว่างอยู่' }}
          </p>
          <p class="mt-1 text-[16px] text-sub">
            {{ filter === 'done' ? 'พอได้ของมาแล้ว กดรูกลมบนป้ายของชิ้นนั้น' : 'กดปุ่ม เพิ่มของ แล้วจดของชิ้นแรกได้เลย' }}
          </p>
        </template>
      </div>
    </main>

    <!-- Phone: full form within thumb reach -->
    <button
      type="button"
      class="fixed right-[max(16px,env(safe-area-inset-right))] bottom-[calc(1.25rem+env(safe-area-inset-bottom))] z-30 grid size-15 place-items-center rounded-full bg-accent text-on-accent shadow-[0_10px_24px_-8px_rgb(0_0_0/0.45)] transition active:scale-90 lg:hidden"
      aria-label="เพิ่มของใหม่"
      @click="openForm(null)"
    >
      <svg viewBox="0 0 16 16" class="size-6 fill-none stroke-current stroke-2" aria-hidden="true"><path d="M8 3v10M3 8h10" stroke-linecap="round" /></svg>
    </button>
    </template>

    <Transition
      enter-from-class="translate-y-4 opacity-0"
      leave-to-class="translate-y-4 opacity-0"
      enter-active-class="transition duration-200 ease-out"
      leave-active-class="transition duration-150 ease-in"
    >
      <div v-if="toast" class="pointer-events-none fixed inset-x-0 bottom-[calc(5.75rem+env(safe-area-inset-bottom))] z-[60] flex justify-center px-4 lg:bottom-6 lg:pl-[264px]" role="status">
        <div class="pointer-events-auto flex max-w-full items-center gap-4 rounded-full bg-ink py-1.5 pr-1.5 pl-5 text-[15px] text-bg shadow-[0_12px_32px_-8px_rgb(0_0_0/0.35)]">
          <span class="min-w-0">
            <span class="block truncate">{{ toast.text }}</span>
            <span v-if="toast.note" class="block text-[13px] opacity-75">{{ toast.note }}</span>
          </span>
          <button type="button" class="min-h-11 shrink-0 rounded-full bg-accent px-4 font-semibold text-on-accent transition active:scale-95" @click="runToast">{{ toast.label }}</button>
        </div>
      </div>
    </Transition>

    <SheetModal :open="!!openGroup" wide :label="openGroup?.name ?? ''" @close="openGroupId = ''">
      <GroupSheet
        v-if="openGroup"
        :group="openGroup"
        @close="openGroupId = ''"
        @edit="openForm(openGroup)"
        @add="openForm(null, { parent: openGroup.id })"
        @toggle="onToggle"
        @edit-item="openForm"
        @remove="onRemove($event.id)"
        @set-image="setImage"
      />
    </SheetModal>
    <SheetModal :open="modalOpen" wide :label="editing ? 'แก้ไขของ' : 'เพิ่มของที่อยากได้'" @close="closeForm">
      <WishForm
        ref="modalForm"
        :key="formKey"
        :item="editing"
        :default-name="preset.name"
        :default-cat="preset.cat ?? currentCat?.id"
        :default-when="preset.when"
        :default-parent="preset.parent"
        @save="onSave"
        @cancel="closeForm"
        @remove="editing && onRemove(editing.id)"
      />
    </SheetModal>
    <SheetModal :open="syncOpen" label="Google Sheet" @close="syncOpen = false">
      <SyncSettings ref="syncPanel" @close="syncOpen = false" />
    </SheetModal>
    <SheetModal :open="catsOpen" label="หมวด" @close="catsOpen = false">
      <CategoryManager ref="catManager" @close="catsOpen = false" @created="catFilter = $event" />
    </SheetModal>
  </div>
</template>
