<script setup lang="ts">
import type { Currency, PricePoint, Wish } from '~/composables/useWishes'
import { sheetKeepsImages } from '~/composables/useWishes'

/** A thing hung on this one, as typed in the form; `id` is set for ones that already exist */
/** `adopt`: an item already noted down, pulled in under this one */
export interface KidDraft { id?: string, name: string, price: string, link: string, unlink?: boolean, adopt?: boolean }

const props = defineProps<{
  item: Wish | null
  /** Category preselected for a new item (the one currently being viewed) */
  defaultCat?: string
  /** Name already typed in the quick note */
  defaultName?: string
  /** Plan preselected when adding from a section */
  defaultWhen?: string
  /** Main item preselected when adding an accessory from its card */
  defaultParent?: string
}>()
const emit = defineEmits<{ save: [wish: Wish, kids: KidDraft[]], cancel: [], remove: [] }>()
const { items, categories, tags, addCategory, childrenOf, addTag, removeTag } = useWishes()

const startParent = props.item?.parent ?? props.defaultParent ?? ''
const f = reactive({
  parent: startParent,
  // An accessory starts in its main item's category
  cat: props.item?.cat ?? (startParent ? items.value.find(w => w.id === startParent)?.cat : undefined) ?? props.defaultCat ?? '',
  when: props.item?.when ?? props.defaultWhen ?? '',
  name: props.item?.name ?? props.defaultName ?? '',
  price: props.item?.price ? String(props.item.price) : '',
  currency: (props.item?.currency ?? 'THB') as Currency,
  link: props.item?.link ?? '',
  shops: [...(props.item?.shops ?? [])],
  prices: (props.item?.prices ?? []).map(p => ({ ...p })),
  note: props.item?.note ?? '',
  image: props.item?.image ?? '',
})
const error = ref('')
const nameEl = ref<HTMLInputElement>()
const shopsEl = ref<HTMLElement>()
const title = computed(() => props.item ? 'แก้ไข' : 'เพิ่มของที่อยากได้')

// The picture: paste it anywhere in the form, drop it on the photo area, or pick a file.
// (sheetKeepsImages: false while the sheet's script is too old to keep pictures)
const pickEl = ref<HTMLInputElement>()
const imageBusy = ref(false)
const imageError = ref('')
const dropping = ref(false)
async function takeImage(job: Promise<string | null>) {
  imageBusy.value = true
  imageError.value = ''
  try {
    const v = await job
    if (v) f.image = v
    else imageError.value = 'ไม่เจอรูปในสิ่งที่วางมา'
  }
  catch (e) { imageError.value = e instanceof Error ? e.message : 'ใส่รูปนี้ไม่ได้' }
  finally { imageBusy.value = false }
}
function onPaste(e: ClipboardEvent) {
  const d = e.clipboardData
  // Only a picture is taken here; pasted text goes to the field as usual.
  if (!d || ![...d.items].some(i => i.kind === 'file' && i.type.startsWith('image/'))) return
  e.preventDefault()
  takeImage(imageFrom(d))
}
function onDrop(e: DragEvent) {
  dropping.value = false
  takeImage(imageFrom(e.dataTransfer))
}
function onPick() {
  const file = pickEl.value?.files?.[0]
  if (file) takeImage(shrinkImage(file))
  if (pickEl.value) pickEl.value.value = ''
}

defineExpose({ focus: () => nameEl.value?.focus() })

// "Buy together with": one level only, so an item that already has accessories can't be one.
// Things hung on this one can be typed right here (a NAS, then its drives) and are saved with it.
const kids = ref<KidDraft[]>(props.item ? childrenOf(props.item.id).map(k => ({ id: k.id, name: k.name, price: k.price ? String(k.price) : '', link: k.link })) : [])
const kidsEl = ref<HTMLElement>()
const hasChildren = computed(() => kids.value.some(k => !k.unlink && (k.id || k.name.trim())))
async function addKid(after?: number) {
  const at = after === undefined ? kids.value.length : after + 1
  kids.value.splice(at, 0, { name: '', price: '', link: '' })
  await nextTick()
  kidsEl.value?.querySelector<HTMLInputElement>(`#wf-kid-${at}`)?.focus()
}
// A set (a PC build) costs what its parts cost; a pick (this chair or that one) is options, only one
// gets bought. Neither has a price of its own.
type Mode = 'one' | 'set' | 'pick'
const mode = ref<Mode>(
  !props.item || !kids.value.length ? 'one'
  : props.item.kind === 'pick' ? 'pick'
  : props.item.kind === 'set' || !props.item.price ? 'set' : 'one',
)
const asSet = computed(() => mode.value !== 'one')
/** Links typed on a group before it became one stay editable, so they can be cleared */
const hadLinks = !!(props.item?.link || props.item?.shops.length)
let priceBefore = ''
function setMode(m: Mode) {
  if (m === mode.value) return
  const was = mode.value
  mode.value = m
  if (was === 'one') {
    priceBefore = f.price
    f.price = ''
    if (!kids.value.some(k => !k.unlink)) addKid()
  }
  else if (m === 'one') f.price = priceBefore
}
const partPrices = computed(() => kids.value
  .filter(k => !k.unlink && (k.id || k.name.trim()))
  .map(k => Number(k.price.replace(/[^\d.]/g, '')) || 0))
const partsTotal = computed(() => partPrices.value.reduce((a, b) => a + b, 0))
const priceRange = computed(() => {
  const p = partPrices.value.filter(Boolean)
  if (!p.length) return ''
  const lo = Math.min(...p)
  const hi = Math.max(...p)
  return lo === hi ? money(lo, f.currency) : `${money(lo, f.currency)} – ${money(hi, f.currency)}`
})
// Things already noted down can be pulled in, e.g. two chairs that turn out to be the options of one.
const adoptable = computed(() => items.value.filter(w =>
  !w.parent && w.id !== props.item?.id && !w.done && !childrenOf(w.id).length && !kids.value.some(k => k.id === w.id)))
function adopt(id: string) {
  const w = items.value.find(x => x.id === id)
  if (!w) return
  const draft: KidDraft = { id: w.id, name: w.name, price: w.price ? String(w.price) : '', link: w.link, adopt: true }
  // A new group starts in the plan and category of what it gathers
  if (!f.when && w.when) f.when = w.when
  if (!f.cat && w.cat) f.cat = w.cat
  // It takes the place of an empty row, if there is one
  const blank = kids.value.findIndex(k => !k.id && !k.name.trim() && !k.price.trim() && !k.link.trim())
  if (blank >= 0) kids.value.splice(blank, 1, draft)
  else kids.value.push(draft)
}
function dropKid(i: number) {
  const k = kids.value[i]!
  // One that already exists is only untied: it stays on the list as a thing of its own.
  if (k.id && !k.adopt) k.unlink = true
  else kids.value.splice(i, 1)
}
/** The main item this one is bought with; an accessory follows its category and timing */
const mainItem = computed(() => hasChildren.value ? undefined : items.value.find(w => w.id === f.parent && !w.parent))

const { rates, loading: rateLoading, failed: rateFailed, refresh: refreshRate } = useRates()
// Accept pasted prices like "HK$1,129.00" or "¥12,800": keep only digits and the decimal point.
const parsedPrice = computed(() => Number(f.price.replace(/[^\d.]/g, '')) || 0)
/** Live "≈ ฿…" preview while typing a foreign price */
const converted = computed(() => {
  const per = thbPer(f.currency, rates.value)
  return f.currency !== 'THB' && per !== null && parsedPrice.value > 0 ? baht(parsedPrice.value * per) : ''
})
const lowest = computed(() => f.prices.reduce<PricePoint | null>((m, p) => (!m || p.price < m.price ? p : m), null))
const seenDate = (at: number) => new Date(at).toLocaleDateString('th-TH', { day: 'numeric', month: 'short' })

const currencyOptions = CURRENCY_CODES.map(c => ({
  value: c,
  label: `${CURRENCIES[c].symbol}  ${CURRENCIES[c].name}`,
  short: c === 'THB' ? '฿' : CURRENCIES[c].symbol,
  hint: c,
}))

const addingCat = ref(false)
const newCat = ref('')
const newCatEl = ref<HTMLInputElement>()
async function startNewCat() {
  addingCat.value = true
  await nextTick()
  newCatEl.value?.focus()
}
// "When to buy" tags: pick one, add your own (it's kept for next time), or delete one everywhere.
const writingWhen = ref(false)
const whenDraft = ref('')
const whenEl = ref<HTMLInputElement>()
const editingTags = ref(false)
const confirmTag = ref<string | null>(null)
function pickWhen(id: string) {
  // Tapping the chosen one again clears it.
  f.when = f.when === id ? '' : id
  writingWhen.value = false
}
async function startCustomWhen() {
  whenDraft.value = ''
  writingWhen.value = true
  editingTags.value = false
  await nextTick()
  whenEl.value?.focus()
}
function saveCustomWhen() {
  const t = whenDraft.value.trim()
  if (t) f.when = addTag(t).id
  writingWhen.value = false
}
const tagUses = (id: string) => items.value.filter(w => w.when === id).length
function deleteTag(id: string) {
  removeTag(id)
  if (f.when === id) f.when = ''
  confirmTag.value = null
  if (!tags.value.length) editingTags.value = false
}

function createCat() {
  const name = newCat.value.trim()
  if (name) f.cat = addCategory(name).id
  newCat.value = ''
  addingCat.value = false
}

async function addShop() {
  f.shops.push('')
  await nextTick()
  shopsEl.value?.querySelector<HTMLInputElement>(`#wf-shop-${f.shops.length - 1}`)?.focus()
}

function submit() {
  error.value = ''
  const name = f.name.trim()
  if (!name) { error.value = 'ใส่ชื่อของก่อนนะ'; nameEl.value?.focus(); return }
  const price = parsedPrice.value
  if (price < 0) { error.value = 'ราคาต้องไม่ติดลบ'; return }
  const link = normUrl(f.link)
  if (link === null) { error.value = 'ลิงก์ Official ไม่ถูกต้อง ลองวางใหม่อีกครั้ง'; return }
  const shops: string[] = []
  for (const s of f.shops) {
    const u = normUrl(s)
    if (u === null) { error.value = 'ลิงก์ร้านอื่นมีอันที่ไม่ถูกต้อง ลองวางใหม่อีกครั้ง'; return }
    if (u && !shops.includes(u)) shops.push(u)
  }
  // Each thing in it can have its own shop page
  const kidLinks: string[] = []
  for (const k of kids.value) {
    const u = k.unlink ? '' : normUrl(k.link)
    if (u === null) { error.value = `ลิงก์ของ ${k.name.trim() || 'ชิ้นที่เพิ่มไว้'} ไม่ถูกต้อง ลองวางใหม่อีกครั้ง`; return }
    kidLinks.push(u)
  }
  emit('save', {
    id: props.item?.id ?? 'w' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    name,
    price,
    currency: f.currency,
    link,
    shops,
    note: f.note.trim(),
    image: f.image,
    kind: mode.value === 'one' ? '' : mode.value,
    cat: mainItem.value ? mainItem.value.cat : categories.value.some(c => c.id === f.cat) ? f.cat : '',
    when: mainItem.value ? '' : f.when.trim().slice(0, 40),
    star: props.item?.star ?? false,
    parent: !hasChildren.value && items.value.some(w => w.id === f.parent && !w.parent) ? f.parent : '',
    // The store adds the new price to this log when it changed.
    prices: f.prices,
    done: props.item?.done ?? false,
    created: props.item?.created ?? Date.now(),
    updatedAt: Date.now(),
  }, mainItem.value ? [] : kids.value
    .filter(k => asSet.value || k.id)
    .map((k, i) => ({ ...k, name: k.name.trim(), link: kidLinks[i] ?? '', price: String(Number(k.price.replace(/[^\d.]/g, '')) || 0) }))
    .filter(k => k.id || k.name))
}


/** Live preview on the tag: the eyelet takes the category color, the line under the name its plan */
const pickedCat = computed(() => categories.value.find(c => c.id === (mainItem.value ? mainItem.value.cat : f.cat)))
const pickedWhen = computed(() => mainItem.value ? undefined : tags.value.find(t => t.id === f.when))
const eyelet = computed(() => pickedCat.value ? CATEGORY_COLORS[pickedCat.value.color] : 'var(--c-sub)')
const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)

const modes: { id: Mode, label: string, hint: string }[] = [
  { id: 'one', label: 'ของชิ้นเดียว', hint: 'ของชิ้นเดียว มีราคาของตัวเอง' },
  { id: 'set', label: 'จัดเป็นชุด', hint: 'เช่น จัดสเปคคอม: ซื้อทุกชิ้น ราคารวมจากทุกชิ้นในชุด' },
  { id: 'pick', label: 'เลือกอย่างใดอย่างหนึ่ง', hint: 'เช่น เก้าอี้รุ่น Pro หรือรุ่นธรรมดา: จะซื้อแค่ตัวเดียว' },
]
const heading = 'mb-2 block text-[13px] font-semibold tracking-wide text-sub'
const box = 'h-11 w-full min-w-0 rounded-xl border border-line bg-bg px-3.5 text-[15px] outline-none transition placeholder:text-sub/80 focus:border-link focus:ring-1 focus:ring-link'
const chip = 'inline-flex min-h-9 max-w-full items-center gap-2 rounded-full px-3.5 text-[14px] font-medium transition active:scale-95'
const chipOn = 'bg-ink text-bg'
const chipOff = 'border border-line bg-card hover:border-sub'
const chipAdd = 'text-link hover:bg-link/10'
const minus = 'grid size-9 shrink-0 place-items-center rounded-full text-sub transition hover:bg-red/10 hover:text-red'
</script>

<template>
  <form
    novalidate
    class="flex flex-col"
    @submit.prevent="submit"
    @keydown.ctrl.enter.prevent="submit"
    @keydown.meta.enter.prevent="submit"
    @paste="onPaste"
  >
    <div class="sticky top-0 z-10 -mx-4 flex items-center justify-between bg-bg/92 py-3 pr-3 pl-5 backdrop-blur-xl lg:static lg:mx-0 lg:bg-transparent lg:px-0 lg:pt-1 lg:pb-4 lg:backdrop-blur-none">
      <h2 class="font-display text-[22px] font-bold">{{ title }}</h2>
      <button type="button" class="grid size-11 place-items-center rounded-full bg-fill transition hover:bg-line active:scale-90" aria-label="ปิด" @click="emit('cancel')">
        <svg viewBox="0 0 16 16" class="size-4 fill-none stroke-current stroke-2" aria-hidden="true"><path d="M3.5 3.5l9 9M12.5 3.5l-9 9" stroke-linecap="round" /></svg>
      </button>
    </div>

    <div class="grid gap-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:gap-8">
      <!-- Left: the card itself, filled in where it will show, with what's used with it below -->
      <div class="flex min-w-0 flex-col self-start">
      <div class="overflow-hidden rounded-[22px] border border-line bg-card shadow-[0_10px_30px_-18px_var(--color-shadow)]">
        <!-- Photo -->
        <div
          class="group/photo relative grid aspect-[16/10] place-items-center bg-fill transition"
          :class="dropping && 'ring-4 ring-accent ring-inset'"
          @dragover.prevent="dropping = true"
          @dragleave.self="dropping = false"
          @drop.prevent="onDrop"
        >
          <img v-if="f.image" :src="f.image" alt="" referrerpolicy="no-referrer" class="absolute inset-0 size-full bg-white object-contain" @error="imageError = 'เปิดรูปจากลิงก์นี้ไม่ได้'">
          <button v-if="!f.image" type="button" class="flex size-full flex-col items-center justify-center gap-2 px-6 text-center text-sub transition hover:text-ink" @click="pickEl?.click()">
            <svg viewBox="0 0 32 32" class="size-9 fill-none stroke-current stroke-[1.6]" aria-hidden="true"><rect x="4" y="6" width="24" height="20" rx="4" /><circle cx="12" cy="13" r="2.5" /><path d="M5 23l7-6 5 4 4-3 6 5" stroke-linejoin="round" /></svg>
            <span class="text-[15px] font-semibold">{{ imageBusy ? 'กำลังย่อรูป…' : 'ใส่รูปสินค้า' }}</span>
            <span class="text-[13px]">กด {{ isMac ? '⌘' : 'Ctrl' }}+V วางรูปที่คัดลอกมา ลากรูปมาวาง หรือคลิกเลือกไฟล์</span>
          </button>
          <div v-else class="absolute right-3 bottom-3 flex gap-1.5 opacity-100 transition lg:opacity-0 lg:group-hover/photo:opacity-100 lg:group-focus-within/photo:opacity-100">
            <button type="button" class="min-h-9 rounded-full bg-black/60 px-3.5 text-[13px] font-medium text-white backdrop-blur hover:bg-black/75" @click="pickEl?.click()">เปลี่ยนรูป</button>
            <button type="button" class="min-h-9 rounded-full bg-black/60 px-3.5 text-[13px] font-medium text-white backdrop-blur hover:bg-black/75" @click="f.image = ''; imageError = ''">เอารูปออก</button>
          </div>
          <input ref="pickEl" type="file" accept="image/*" class="sr-only" tabindex="-1" aria-label="เลือกรูปสินค้า" @change="onPick">
        </div>
        <p v-if="imageError" class="border-b border-line bg-red/10 px-5 py-2 text-[13px] text-red">{{ imageError }}</p>
        <p v-else-if="f.image && !sheetKeepsImages" class="border-b border-line bg-orange/10 px-5 py-2 text-[13px]">รูปจะอยู่แค่ในเครื่องนี้ จนกว่าจะอัปเดต Apps Script ของ Google Sheet</p>

        <div class="p-5">

        <label for="wf-name" class="sr-only">ชื่อของ</label>
        <input
          id="wf-name"
          ref="nameEl"
          v-model="f.name"
          class="w-full min-w-0 border-b-2 border-transparent bg-transparent pb-1 text-[22px] leading-snug font-semibold outline-none placeholder:font-normal placeholder:text-sub/70 focus:border-link"
          maxlength="120"
          placeholder="ชื่อของที่อยากได้"
          autocomplete="off"
        >
        <p class="mt-1 min-h-5 text-[14px] text-sub">
          {{ [pickedCat?.name, pickedWhen?.label].filter(Boolean).join(' · ') || 'เลือกหมวดกับแผนซื้อได้ทางขวา' }}
        </p>

        <div v-if="!mainItem" class="mt-3 inline-flex max-w-full flex-wrap rounded-[20px] bg-fill p-1 text-[14px] font-medium" role="group" aria-label="ของชิ้นนี้เป็น">
          <button
            v-for="m in modes"
            :key="m.id"
            type="button"
            :aria-pressed="mode === m.id"
            :title="m.hint"
            class="min-h-9 rounded-full px-4 transition"
            :class="mode === m.id ? 'bg-card shadow-sm' : 'text-sub hover:text-ink'"
            @click="setMode(m.id)"
          >
            {{ m.label }}
          </button>
        </div>

        <div v-if="asSet" class="mt-4">
          <p class="text-[13px] font-semibold tracking-wide text-sub">{{ mode === 'pick' ? 'ช่วงราคา' : 'ราคารวมทั้งชุด' }}</p>
          <div class="flex items-end gap-2">
            <PopupMenu v-model="f.currency" :options="currencyOptions" label="สกุลเงิน" hide-label class="mb-1 shrink-0" />
            <p v-if="mode === 'pick'" class="font-display text-[30px] leading-tight font-bold tabular-nums" :class="!priceRange && 'text-sub/50'" aria-live="polite">{{ priceRange || '0' }}</p>
            <p v-else class="font-display text-[34px] leading-tight font-bold tabular-nums" :class="!partsTotal && 'text-sub/50'" aria-live="polite">{{ partsTotal ? money(partsTotal, f.currency) : '0' }}</p>
          </div>
          <p class="pt-1 text-[13px] text-sub">{{ mode === 'pick' ? 'จะซื้อแค่อย่างใดอย่างหนึ่งจากตัวเลือกด้านล่าง' : 'รวมจากราคาของแต่ละชิ้นในชุดด้านล่าง' }}</p>
        </div>
        <template v-else>

        <div class="mt-4 flex items-end gap-2">
          <PopupMenu v-model="f.currency" :options="currencyOptions" label="สกุลเงิน" hide-label class="mb-1 shrink-0" />
          <label for="wf-price" class="sr-only">ราคา</label>
          <input
            id="wf-price"
            v-model="f.price"
            class="w-full min-w-0 border-b-2 border-line bg-transparent pb-0.5 font-display text-[34px] leading-tight font-bold tabular-nums outline-none placeholder:text-sub/50 focus:border-link"
            inputmode="decimal"
            placeholder="ราคา"
            autocomplete="off"
          >
        </div>
        <!-- Foreign price: show what it is in baht at the current rate -->
        <p v-if="f.currency !== 'THB'" class="flex flex-wrap items-center gap-x-1.5 pt-1.5 text-[13px] text-sub" aria-live="polite">
          <template v-if="rates && thbPer(f.currency, rates) !== null">
            <span v-if="converted" class="font-semibold text-ink tabular-nums">≈ {{ converted }}</span>
            <span class="tabular-nums">({{ rateLine(f.currency, rates) }}</span>
            <span>อัปเดต {{ ratesWhen(rates) }})</span>
          </template>
          <span v-else-if="rateLoading">กำลังโหลดอัตราแลกเปลี่ยน…</span>
          <template v-else-if="rateFailed">
            <span>โหลดอัตราแลกเปลี่ยนไม่ได้ ราคาจะแปลงเป็นบาทเมื่อออนไลน์</span>
            <button type="button" class="font-medium text-link hover:underline" @click="refreshRate(true)">ลองใหม่</button>
          </template>
        </p>
        </template>

        <!-- A set or a pick is bought through its parts, each with its own shop page -->
        <div v-if="!asSet || hadLinks" class="mt-5 border-t-2 border-dashed border-line pt-4">
          <p :class="heading">ซื้อได้ที่</p>
          <div ref="shopsEl" class="flex flex-col gap-2">
            <label class="relative block">
              <span class="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 rounded-md bg-ink px-1.5 py-0.5 text-[11px] font-bold tracking-wide text-bg">Official</span>
              <input id="wf-link" v-model="f.link" :class="[box, 'pl-[74px]']" type="url" placeholder="เว็บหรือร้านของแบรนด์" aria-label="ลิงก์ Official" autocomplete="off">
            </label>
            <div v-for="(_, i) in f.shops" :key="i" class="flex items-center gap-1">
              <input :id="`wf-shop-${i}`" v-model="f.shops[i]" :class="box" type="url" placeholder="Shopee, Lazada, …" aria-label="ลิงก์ร้านอื่น" autocomplete="off">
              <button type="button" :class="minus" aria-label="ลบลิงก์ร้านนี้" @click="f.shops.splice(i, 1)">
                <svg viewBox="0 0 16 16" class="size-4 fill-none stroke-current stroke-[1.8]" aria-hidden="true"><path d="M3.5 3.5l9 9M12.5 3.5l-9 9" stroke-linecap="round" /></svg>
              </button>
            </div>
            <button type="button" :class="[chip, chipAdd, '-ml-3 self-start']" @click="addShop">+ ร้านอื่น</button>
          </div>
        </div>

        <div class="mt-4">
          <label for="wf-note" :class="heading">โน้ต</label>
          <textarea id="wf-note" v-model="f.note" rows="2" maxlength="500" :class="[box, 'block h-auto resize-none py-2.5']" placeholder="สี ขนาด รุ่น หรือรอช่วงลดราคา" />
        </div>
        </div>
      </div>

      <div v-if="!mainItem" ref="kidsEl" class="flex flex-col">
        <p v-if="asSet" class="mt-4 ml-8 text-[13px] font-semibold tracking-wide text-sub">{{ mode === 'pick' ? 'ตัวเลือก' : 'ของในชุด' }}</p>
        <p v-else-if="kids.some(k => k.id && !k.unlink)" class="mt-4 ml-8 text-[13px] font-semibold tracking-wide text-sub">ของที่ห้อยอยู่</p>
        <template v-for="(k, i) in kids" :key="i">
          <div
            v-if="!k.unlink && (asSet || k.id)"
            class="relative mt-2 ml-8 flex flex-wrap items-center gap-x-2 rounded-2xl border border-line bg-card py-1 pr-1 pl-2"
          >
            <span class="pointer-events-none absolute top-1/2 -left-5 h-0.5 w-5" :style="{ background: eyelet }" aria-hidden="true" />
            <span class="pointer-events-none absolute -top-2 -left-5 h-[calc(50%+9px)] w-0.5" :style="{ background: eyelet }" aria-hidden="true" />
            <input
              :id="`wf-kid-${i}`"
              v-model="k.name"
              class="h-10 min-w-0 flex-1 rounded-lg bg-transparent px-2 text-[15px] font-medium outline-none placeholder:font-normal placeholder:text-sub/80 focus:bg-bg"
              maxlength="120"
              :placeholder="mode === 'pick' ? `ตัวเลือกที่ ${i + 1}` : asSet ? (i === 0 ? 'เช่น CPU, การ์ดจอ, RAM' : 'ชิ้นต่อไป') : (i === 0 ? 'เช่น HDD, เคส, ฟิล์มกันรอย' : 'ของอีกชิ้น')"
              aria-label="ชื่อของที่ห้อยด้วย"
              autocomplete="off"
              @keydown.enter.exact.prevent="addKid(i)"
            >
            <input
              v-model="k.price"
              class="h-10 w-28 shrink-0 rounded-lg bg-transparent px-2 text-right text-[15px] font-semibold tabular-nums outline-none placeholder:font-normal placeholder:text-sub/80 focus:bg-bg"
              inputmode="decimal"
              placeholder="ราคา"
              :aria-label="`ราคา ${k.name || 'ของที่ห้อยด้วย'}`"
              autocomplete="off"
              @keydown.enter.exact.prevent="addKid(i)"
            >
            <button type="button" :class="minus" :aria-label="k.id ? `แยก ${k.name} ออกไปเป็นของอีกชิ้น` : 'ลบช่องนี้'" :title="k.id ? 'แยกออกไปเป็นของอีกชิ้น' : 'ลบช่องนี้'" @click="dropKid(i)">
              <svg viewBox="0 0 16 16" class="size-4 fill-none stroke-current stroke-[1.8]" aria-hidden="true"><path d="M3.5 3.5l9 9M12.5 3.5l-9 9" stroke-linecap="round" /></svg>
            </button>
            <label class="flex w-full min-w-0 items-center gap-1.5 pb-1 pl-2 text-sub">
              <svg viewBox="0 0 16 16" class="size-3.5 shrink-0 fill-none stroke-current stroke-[1.6]" aria-hidden="true"><path d="M6.5 9.5l3-3M7 4.5l1-1a2.5 2.5 0 0 1 3.5 3.5l-1 1M9 11.5l-1 1A2.5 2.5 0 0 1 4.5 9l1-1" stroke-linecap="round" /></svg>
              <input
                v-model="k.link"
                type="url"
                class="h-8 min-w-0 flex-1 rounded-lg bg-transparent px-1.5 text-[13.5px] text-link outline-none placeholder:text-sub/70 focus:bg-bg"
                placeholder="ลิงก์หน้าสินค้า (ถ้ามี)"
                :aria-label="`ลิงก์ ${k.name || 'ของชิ้นนี้'}`"
                autocomplete="off"
                @keydown.enter.exact.prevent="addKid(i)"
              >
            </label>
          </div>
        </template>
        <div v-if="asSet" class="mt-2 ml-6 flex flex-wrap items-center gap-1">
          <button type="button" class="min-h-10 rounded-full px-3.5 text-[14px] font-medium text-link transition hover:bg-link/10 active:scale-95" @click="addKid()">
            {{ mode === 'pick' ? '+ เพิ่มตัวเลือก' : '+ เพิ่มชิ้นในชุด' }}
          </button>
          <label v-if="adoptable.length" class="relative inline-flex min-h-10 items-center rounded-full px-3.5 text-[14px] font-medium text-link transition focus-within:ring-2 focus-within:ring-link hover:bg-link/10">
            + ดึงของที่จดไว้มาใส่
            <select
              class="absolute inset-0 cursor-pointer opacity-0"
              aria-label="ดึงของที่จดไว้มาใส่"
              @change="adopt(($event.target as HTMLSelectElement).value); ($event.target as HTMLSelectElement).value = ''"
            >
              <option value="">เลือกของที่จดไว้</option>
              <option v-for="w in adoptable" :key="w.id" :value="w.id">{{ w.name }}{{ w.price ? ` · ${money(w.price, w.currency)}` : '' }}</option>
            </select>
          </label>
        </div>
        <p v-if="kids.some(k => k.unlink)" class="ml-8 text-[13px] text-sub">ชิ้นที่เอาออกจะแยกไปเป็นการ์ดของตัวเองเมื่อบันทึก</p>
      </div>
      </div>

      <!-- Right: where it goes in the plan -->
      <div class="flex flex-col gap-6">
        <p v-if="mainItem" class="rounded-2xl bg-fill px-4 py-3 text-[14px]">
          ห้อยอยู่กับ <span class="font-semibold">{{ mainItem.name }}</span> หมวดกับแผนซื้อจึงใช้ตามชิ้นนั้น
        </p>

        <div v-if="!mainItem">
          <div class="flex items-start justify-between">
            <p :class="heading">จะซื้อเมื่อไหร่</p>
            <button v-if="tags.length" type="button" class="-mt-2 min-h-9 text-[13px] font-medium text-link hover:underline" @click="editingTags = !editingTags; confirmTag = null; writingWhen = false">
              {{ editingTags ? 'เสร็จ' : 'แก้ไขป้าย' }}
            </button>
          </div>
          <!-- Deleting a tag removes it from every item that has it -->
          <div v-if="confirmTag" class="mb-2 flex items-center gap-3 rounded-2xl bg-red/10 px-4 py-1 text-[14px]" role="alert">
            <span class="min-w-0 flex-1">
              ลบป้าย “{{ tags.find(t => t.id === confirmTag)?.label }}”?
              <span v-if="tagUses(confirmTag)" class="text-sub">ของ {{ tagUses(confirmTag) }} ชิ้นที่ใช้ป้ายนี้จะไม่มีป้าย</span>
            </span>
            <button type="button" class="min-h-9 shrink-0 font-medium" @click="confirmTag = null">ยกเลิก</button>
            <button type="button" class="min-h-9 shrink-0 font-semibold text-red" @click="deleteTag(confirmTag)">ลบ</button>
          </div>
          <div role="group" aria-label="จะซื้อเมื่อไหร่" class="flex flex-wrap gap-2">
            <template v-for="t in tags" :key="t.id">
              <button v-if="editingTags" type="button" :class="[chip, chipOff, 'text-red']" :aria-label="`ลบป้าย ${t.label}`" @click="confirmTag = t.id">
                <span class="truncate">{{ t.label }}</span>
                <svg viewBox="0 0 16 16" class="size-3.5 fill-none stroke-current stroke-2" aria-hidden="true"><path d="M3.5 3.5l9 9M12.5 3.5l-9 9" stroke-linecap="round" /></svg>
              </button>
              <!-- Clicking the chosen one again clears it -->
              <button v-else type="button" :aria-pressed="f.when === t.id" :class="[chip, f.when === t.id ? chipOn : chipOff]" @click="pickWhen(t.id)">
                <span class="size-2.5 shrink-0 rounded-full" :style="{ background: t.color }" aria-hidden="true" />
                <span class="truncate">{{ t.label }}</span>
              </button>
            </template>
            <!-- The user's own words become a tag that can be picked again -->
            <div v-if="writingWhen" class="inline-flex max-w-full items-center rounded-full border border-link bg-card py-0.5 pr-0.5 pl-3.5">
              <input
                id="wf-when" ref="whenEl" v-model="whenDraft" class="w-40 min-w-0 bg-transparent text-[14px] outline-none placeholder:text-sub/80" maxlength="40" placeholder="เช่น รอเงินเดือนออก" autocomplete="off"
                @keydown.enter.prevent="saveCustomWhen" @keydown.esc.stop.prevent="writingWhen = false"
              >
              <button type="button" class="min-h-8 shrink-0 rounded-full bg-accent px-3.5 text-[14px] font-medium text-on-accent active:scale-95" @click="saveCustomWhen">เพิ่ม</button>
            </div>
            <button v-else-if="!editingTags" type="button" :class="[chip, chipAdd]" @click="startCustomWhen">+ เขียนเอง</button>
          </div>
        </div>

        <div v-if="!mainItem">
          <p :class="heading">หมวด <span class="font-normal tracking-normal">· ไม่เลือกก็ได้</span></p>
          <!-- Nothing picked means no category; clicking the picked one again unpicks it -->
          <div role="group" aria-label="หมวด" class="flex flex-wrap gap-2">
            <button
              v-for="c in categories.map(x => ({ id: x.id, name: x.name, color: CATEGORY_COLORS[x.color] as string }))"
              :key="c.id"
              type="button"
              :aria-pressed="f.cat === c.id"
              :class="[chip, f.cat === c.id ? chipOn : chipOff]"
              @click="f.cat = f.cat === c.id ? '' : c.id"
            >
              <span v-if="c.color" class="size-3 shrink-0 rounded-full border-[3px]" :style="{ borderColor: c.color }" aria-hidden="true" />
              <span class="truncate">{{ c.name }}</span>
            </button>
            <div v-if="addingCat" class="inline-flex max-w-full items-center rounded-full border border-link bg-card py-0.5 pr-0.5 pl-3.5">
              <input
                id="wf-newcat" ref="newCatEl" v-model="newCat" class="w-32 min-w-0 bg-transparent text-[14px] outline-none placeholder:text-sub/80" maxlength="40" placeholder="ชื่อหมวดใหม่" autocomplete="off"
                @keydown.enter.prevent="createCat" @keydown.esc.stop.prevent="addingCat = false; newCat = ''"
              >
              <button type="button" class="min-h-8 shrink-0 rounded-full bg-accent px-3.5 text-[14px] font-medium text-on-accent active:scale-95" @click="createCat">เพิ่ม</button>
            </div>
            <button v-else type="button" :class="[chip, chipAdd]" @click="startNewCat">+ หมวดใหม่</button>
          </div>
        </div>


        <!-- Price log: every saved price change lands here; newest first -->
        <div v-if="f.prices.length">
          <p :class="heading">ราคาที่เคยเจอ<span v-if="lowest" class="font-normal tracking-normal"> · ต่ำสุด {{ money(lowest.price, f.currency) }}</span></p>
          <div class="max-h-44 overflow-y-auto rounded-2xl border border-line bg-card px-4">
            <div v-for="p in [...f.prices].reverse()" :key="p.at" class="flex min-h-10 items-center gap-3 border-b border-line last:border-b-0">
              <span class="w-16 shrink-0 text-[13px] text-sub tabular-nums">{{ seenDate(p.at) }}</span>
              <span class="flex-1 text-[15px] tabular-nums" :class="p === lowest && 'font-semibold text-green'">{{ money(p.price, f.currency) }}</span>
              <button type="button" :class="[minus, '-mr-2']" :aria-label="`ลบราคา ${money(p.price, f.currency)} วันที่ ${seenDate(p.at)}`" @click="f.prices = f.prices.filter(x => x !== p)">
                <svg viewBox="0 0 16 16" class="size-3.5 fill-none stroke-current stroke-[1.8]" aria-hidden="true"><path d="M3.5 3.5l9 9M12.5 3.5l-9 9" stroke-linecap="round" /></svg>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>

    <div class="sticky bottom-[calc(-1.5rem-env(safe-area-inset-bottom))] z-10 -mx-4 mt-6 -mb-[calc(1.5rem+env(safe-area-inset-bottom))] flex flex-wrap items-center gap-2 border-t border-line bg-bg/92 px-4 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))] backdrop-blur-xl lg:-bottom-7 lg:-mx-7 lg:-mb-7 lg:px-7 lg:pb-5">
      <button v-if="item" type="button" class="min-h-11 rounded-full px-4 text-[15px] font-semibold text-red transition hover:bg-red/10 active:scale-95" @click="emit('remove')">ลบ</button>
      <p v-if="error" class="min-w-0 flex-1 text-[14px] text-red" role="alert">{{ error }}</p>
      <span v-else class="flex-1" />
      <span class="hidden text-[13px] text-sub lg:inline"><kbd class="rounded border border-line px-1.5 font-sans">{{ isMac ? '⌘' : 'Ctrl' }}</kbd> + <kbd class="rounded border border-line px-1.5 font-sans">Enter</kbd> บันทึก</span>
      <button type="button" class="hidden min-h-11 rounded-full px-5 text-[15px] font-medium transition hover:bg-fill lg:block" @click="emit('cancel')">ยกเลิก</button>
      <button type="submit" class="min-h-11 flex-1 rounded-full bg-accent px-8 text-[16px] font-semibold text-on-accent transition hover:brightness-105 active:scale-[0.98] lg:flex-none">{{ item ? 'บันทึก' : 'จดไว้' }}</button>
    </div>
  </form>
</template>
