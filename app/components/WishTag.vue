<script setup lang="ts">
// One wish as a product card: the photo first, then name, price and where to buy it. Drop a picture
// on the photo to set it. A set or a pick is drawn as a little notebook of cards: it opens to show
// what's inside, each thing a card of its own.
import type { Category, Wish } from '~/composables/useWishes'

const props = defineProps<{
  wish: Wish
  category?: Category
  /** Show when it's planned for; off when the list is already grouped that way */
  showWhen?: boolean
  /** Things in it (parts of a set, options of a pick, or older accessories) */
  children: Wish[]
  /** Shown inside an opened pick: "got it" reads as choosing this option */
  option?: boolean
}>()
const emit = defineEmits<{
  toggle: [], edit: [], remove: [], open: [],
  addChild: [], toggleChild: [child: Wish], editChild: [child: Wish],
  setImage: [image: string],
}>()

const { rates } = useRates()
const { tagOf } = useWishes()
/** Baht where the rate is known; until it loads, the original amount */
const priceOf = (w: Wish) => {
  if (!w.price) return ''
  const t = priceThb(w, rates.value)
  return t !== null ? baht(t) : money(w.price, w.currency)
}
const isForeign = computed(() => props.wish.currency !== 'THB' && props.wish.price > 0 && priceThb(props.wish, rates.value) !== null)
const when = computed(() => props.showWhen ? tagOf(props.wish) : undefined)
const setTotal = computed(() => [props.wish, ...props.children].reduce((a, w) => a + (priceThb(w, rates.value) ?? 0), 0))
const low = computed(() => lowestSeen(props.wish))
/** A set (a PC build, say): no price of its own, it costs what its parts cost */
const isSet = computed(() => props.children.length > 0 && (props.wish.kind === 'set' || (!props.wish.kind && !props.wish.price)))
/** Options (this chair or that one): only one gets bought */
const isPick = computed(() => props.wish.kind === 'pick' && props.children.length > 0)
const isGroup = computed(() => isSet.value || isPick.value)
/** Pages drawn under a notebook card: one per thing inside, so a fuller one looks thicker */
const pages = computed(() => Math.min(props.children.length, 6))
const picked = computed(() => isPick.value ? props.children.find(k => k.done) : undefined)
const cheapest = computed(() => [...props.children]
  .filter(k => k.price)
  .sort((a, b) => (priceThb(a, rates.value) ?? Infinity) - (priceThb(b, rates.value) ?? Infinity))[0])
const several = computed(() => new Set(props.children.filter(k => k.price).map(k => priceThb(k, rates.value))).size > 1)
/** The one price the card leads with, and the word in front of it */
const lead = computed(() => {
  if (isPick.value) {
    if (picked.value) return { label: 'เลือก', price: priceOf(picked.value) }
    return { label: several.value ? 'เริ่ม' : '', price: cheapest.value ? priceOf(cheapest.value) : '' }
  }
  if (isSet.value) return { label: 'รวม', price: setTotal.value ? baht(setTotal.value) : '' }
  return { label: '', price: priceOf(props.wish) }
})
/** The cover of a notebook: its own picture, or up to four of the pictures inside */
const collage = computed(() => isGroup.value && !props.wish.image ? props.children.filter(k => k.image).slice(0, 4) : [])
const badge = computed(() => isSet.value
  ? `ชุด ${props.children.length} ชิ้น`
  : picked.value ? 'เลือกแล้ว' : `${props.children.length} ตัวเลือก`)
const links = computed(() => [
  ...(props.wish.link ? [{ url: props.wish.link, label: 'Official' }] : []),
  ...props.wish.shops.map(url => ({ url, label: shopName(url) })),
])
const tone = computed(() => props.category ? CATEGORY_COLORS[props.category.color] as string : 'var(--c-sub)')
const gotLabel = computed(() => props.option ? (props.wish.done ? 'เลือกตัวนี้แล้ว' : 'เลือกตัวนี้') : 'ได้แล้ว')

// A picture dropped on the photo becomes this item's picture.
const dropping = ref(false)
const busy = ref(false)
const broken = ref(false)
watch(() => props.wish.image, () => { broken.value = false })
function onDragOver(e: DragEvent) {
  if (!dragHasImage(e)) return
  e.preventDefault()
  e.stopPropagation()
  dropping.value = true
}
async function onDrop(e: DragEvent) {
  if (!dragHasImage(e)) return
  e.preventDefault()
  e.stopPropagation()
  dropping.value = false
  busy.value = true
  try {
    const v = await imageFrom(e.dataTransfer)
    if (v) emit('setImage', v)
  }
  catch { /* not a picture we can read */ }
  finally { busy.value = false }
}
function onDragStart(e: DragEvent) {
  e.dataTransfer?.setData('application/x-wish', props.wish.id)
  if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move'
}

// "Got it" is here too, besides the button that shows on the photo. A pick has none of its own:
// choosing one of its options is what settles it.
const actions = computed(() => [
  ...(isGroup.value ? [{ id: 'open', label: 'เปิดดู' }] : []),
  ...(isPick.value ? [] : [{ id: 'toggle', label: props.wish.done ? 'ย้ายกลับไปอยากได้' : gotLabel.value }]),
  { id: 'edit', label: isGroup.value ? 'แก้ไขชื่อและรายการ' : 'แก้ไข' },
  ...(isSet.value ? [{ id: 'addChild', label: 'เพิ่มชิ้นในชุด' }] : isPick.value ? [{ id: 'addChild', label: 'เพิ่มตัวเลือก' }] : []),
  { id: 'remove', label: 'ลบ', danger: true },
])
function onMenu(id: string) {
  if (id === 'open') emit('open')
  else if (id === 'toggle') emit('toggle')
  else if (id === 'edit') emit('edit')
  else if (id === 'addChild') emit('addChild')
  else emit('remove')
}
</script>

<template>
  <li class="group/card relative min-w-0" :style="isGroup ? { paddingBottom: `${pages * 5}px` } : undefined" @dragstart="onDragStart">
    <!-- A notebook: one page peeks out under the cover for each thing inside (up to 6) -->
    <template v-if="isGroup">
      <span
        v-for="i in pages"
        :key="i"
        class="absolute h-10 rounded-b-[20px] border border-line bg-card"
        :style="{ left: `${(pages - i + 1) * 5}px`, right: `${(pages - i + 1) * 5}px`, bottom: `${(i - 1) * 5}px`, opacity: 1 - (pages - i) * 0.08 }"
        aria-hidden="true"
      />
    </template>

    <article class="relative flex flex-col overflow-hidden rounded-[22px] border border-line bg-card shadow-[0_1px_2px_rgb(0_0_0/0.04),0_10px_28px_-18px_var(--color-shadow)] transition duration-200 group-hover/card:-translate-y-0.5 group-hover/card:shadow-[0_2px_4px_rgb(0_0_0/0.05),0_18px_36px_-18px_var(--color-shadow)]">
      <!-- Photo (a short band until there is one) -->
      <div
        class="relative overflow-hidden transition"
        :class="[(wish.image && !broken) || collage.length ? 'aspect-[4/3]' : 'aspect-[5/2]', dropping && 'ring-4 ring-accent ring-inset']"
        :style="wish.image && !broken ? { background: '#fff' } : { background: `color-mix(in oklab, ${tone} 8%, var(--c-card))` }"
        @dragover="onDragOver"
        @dragleave.self="dropping = false"
        @drop="onDrop"
      >
        <img
          v-if="wish.image && !broken"
          :src="wish.image"
          alt=""
          loading="lazy"
          draggable="false"
          referrerpolicy="no-referrer"
          class="size-full object-contain p-3 transition duration-300 group-hover/card:scale-[1.03]"
          :class="wish.done && 'opacity-60 grayscale'"
          @error="broken = true"
        >
        <div v-else-if="collage.length" class="grid size-full gap-px bg-line" :class="collage.length > 1 && 'grid-cols-2'">
          <img
            v-for="(k, i) in collage"
            :key="k.id"
            :src="k.image"
            alt=""
            loading="lazy"
            draggable="false"
            referrerpolicy="no-referrer"
            class="size-full min-h-0 bg-white object-contain p-2"
            :class="[collage.length === 3 && i === 0 && 'row-span-2', wish.done && 'opacity-60 grayscale']"
          >
        </div>
        <div v-else class="grid size-full place-items-center" :style="{ color: tone }">
          <span class="flex items-center gap-2">
            <svg v-if="isGroup" viewBox="0 0 32 32" class="size-8 fill-none stroke-current stroke-[1.5] opacity-60" aria-hidden="true">
              <rect x="7" y="5" width="18" height="22" rx="3" /><path d="M11 5v22M15 11h6M15 15h6" stroke-linecap="round" />
            </svg>
            <svg v-else viewBox="0 0 32 32" class="size-8 fill-none stroke-current stroke-[1.5] opacity-60" aria-hidden="true">
              <path d="M12 6h13a3 3 0 0 1 3 3v14a3 3 0 0 1-3 3H12l-8-8v-4z" stroke-linejoin="round" /><circle cx="12" cy="16" r="2.4" />
            </svg>
            <span class="text-[12.5px] font-medium text-sub opacity-0 transition group-hover/card:opacity-100">{{ busy ? 'กำลังใส่รูป…' : 'ลากรูปมาวางได้' }}</span>
          </span>
        </div>

        <span v-if="category" class="absolute top-2.5 left-2.5 z-1 inline-flex h-7 max-w-[65%] items-center gap-1.5 rounded-full bg-card/90 px-2.5 text-[12.5px] font-semibold shadow-sm backdrop-blur">
          <span class="size-2 shrink-0 rounded-full" :style="{ background: tone }" aria-hidden="true" />
          <span class="truncate">{{ category.name }}</span>
        </span>
        <span class="absolute top-1.5 right-1.5 z-1 rounded-full bg-card/90 shadow-sm backdrop-blur">
          <ActionMenu :label="`ตัวเลือกของ ${wish.name}`" :actions="actions" @pick="onMenu" />
        </span>
        <!-- "Got it": shows when pointing at the card (always on touch screens, and once it's got) -->
        <button
          v-if="!isPick"
          type="button"
          class="absolute right-2.5 bottom-2.5 z-1 inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold shadow-sm backdrop-blur transition active:scale-95"
          :class="wish.done
            ? 'bg-green text-bg'
            : 'bg-card/90 text-ink opacity-100 hover:bg-accent hover:text-on-accent focus-visible:opacity-100 lg:opacity-0 lg:group-hover/card:opacity-100'"
          :aria-label="wish.done ? `ย้าย ${wish.name} กลับไปอยากได้` : `${gotLabel} ${wish.name}`"
          :title="wish.done ? 'ย้ายกลับไปอยากได้' : gotLabel"
          @click="emit('toggle')"
        >
          <svg viewBox="0 0 16 16" class="size-3.5 fill-none stroke-current stroke-[2.6]" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7" stroke-linecap="round" stroke-linejoin="round" /></svg>
          {{ wish.done && option ? 'เลือกแล้ว' : wish.done ? 'ได้แล้ว' : gotLabel }}
        </button>
      </div>

      <!-- Name, price, shops -->
      <div class="flex flex-col px-4 pt-3 pb-3.5">
        <!-- A notebook says what it is first, so its name gets the whole width -->
        <span v-if="isGroup" class="mb-1.5 self-start rounded-full px-2 py-0.5 text-[12px] font-medium" :class="picked ? 'bg-green/15 text-green' : 'bg-fill text-sub'">{{ badge }}</span>
        <div class="flex items-start gap-2">
          <h3 class="line-clamp-2 min-w-0 flex-1 text-[16px] leading-snug font-semibold break-words">
            <!-- after: makes the whole card open it; other controls sit above it -->
            <button
              type="button"
              class="text-left after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:rounded-[22px] focus-visible:after:ring-2 focus-visible:after:ring-link"
              :class="wish.done && !isGroup && 'text-sub line-through decoration-sub/60'"
              :title="isGroup ? `เปิดดู ${wish.name}` : wish.name"
              @click="isGroup ? emit('open') : emit('edit')"
            >
              {{ wish.name }}
            </button>
          </h3>
        </div>
        <p v-if="when" class="mt-0.5 text-[12.5px] text-sub">{{ when.label }}</p>
        <p v-if="wish.note" class="mt-1 line-clamp-2 text-[13.5px] leading-snug text-sub" :title="wish.note">{{ wish.note }}</p>

        <p class="mt-2 flex flex-wrap items-baseline gap-x-1.5">
          <span v-if="lead.label && lead.price" class="text-[13px] font-medium text-sub">{{ lead.label }}</span>
          <span v-if="lead.price" class="font-display text-[22px] leading-none font-bold tabular-nums" :class="wish.done && 'text-sub'">{{ lead.price }}</span>
          <span v-else class="text-[14px] text-sub">ยังไม่ใส่ราคา</span>
        </p>
        <p v-if="isForeign || low" class="mt-1 flex flex-wrap gap-x-2 text-[12px] leading-tight tabular-nums">
          <span v-if="isForeign" class="text-sub">{{ money(wish.price, wish.currency) }}</span>
          <span v-if="low" class="font-medium text-green">เคยถูกสุด {{ money(low.price, wish.currency) }}</span>
        </p>
        <!-- What's inside, at a glance -->
        <p v-if="isGroup" class="mt-1.5 line-clamp-1 text-[13px] text-sub">
          {{ children.map(k => k.name).join(isPick ? ' หรือ ' : ' · ') }}
        </p>

        <div v-if="links.length" class="relative z-1 -mx-2 mt-1.5 flex flex-wrap gap-0.5">
          <a
            v-for="l in links"
            :key="l.url"
            :href="l.url"
            target="_blank"
            rel="noopener noreferrer"
            :title="l.url"
            draggable="false"
            class="inline-flex h-7 max-w-full items-center gap-1 rounded-full px-2 text-[12.5px] font-medium text-link transition hover:bg-link/10"
          >
            <span class="truncate">{{ l.label }}</span>
            <svg viewBox="0 0 12 12" class="size-2.5 shrink-0 fill-none stroke-current stroke-[1.6]" aria-hidden="true"><path d="M3.5 8.5l5-5M4.5 3.5h4v4" stroke-linecap="round" stroke-linejoin="round" /></svg>
          </a>
        </div>
      </div>

      <!-- Things used with a single item (from before sets): a receipt, total at the bottom -->
      <div v-if="children.length && !isGroup" class="mx-4 mb-4 rounded-2xl bg-fill/60 px-3 pt-2 pb-2.5">
        <ul class="flex flex-col">
          <li v-for="k in children" :key="k.id" class="relative flex min-h-9 items-center gap-2">
            <button
              type="button"
              class="group/chk relative z-1 -ml-1 grid size-7 shrink-0 place-items-center rounded-md active:scale-90"
              :aria-label="k.done ? `ย้าย ${k.name} กลับไปอยากได้` : `ได้ ${k.name} แล้ว`"
              :title="k.done ? 'ย้ายกลับไปอยากได้' : 'ได้ชิ้นนี้แล้ว'"
              @click="emit('toggleChild', k)"
            >
              <span class="grid size-4 place-items-center rounded-[5px] border-[1.5px] transition" :class="k.done ? 'border-green bg-green' : 'border-sub/50 group-hover/chk:border-accent group-hover/chk:bg-accent'">
                <svg viewBox="0 0 16 16" class="size-2.5 fill-none stroke-[3]" :class="k.done ? 'stroke-bg' : 'stroke-on-accent opacity-0 group-hover/chk:opacity-100'" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7" stroke-linecap="round" stroke-linejoin="round" /></svg>
              </span>
            </button>
            <button
              type="button"
              class="min-w-0 truncate text-left text-[13.5px] after:absolute after:inset-0 hover:text-link"
              :class="k.done ? 'text-sub line-through decoration-sub/60' : 'text-ink'"
              :title="`แก้ไข ${k.name}`"
              @click="emit('editChild', k)"
            >
              {{ k.name }}
            </button>
            <span class="mx-0.5 h-0 min-w-3 flex-1 translate-y-1 border-b border-dotted border-sub/40" aria-hidden="true" />
            <span class="shrink-0 text-[13.5px] font-medium tabular-nums" :class="k.done ? 'text-sub line-through' : !k.price && 'text-sub'">{{ priceOf(k) || '—' }}</span>
          </li>
        </ul>
        <p v-if="setTotal" class="mt-1.5 flex items-baseline justify-between gap-2 border-t border-line pt-2">
          <span class="text-[13px] font-semibold text-sub">รวมทั้งชุด</span>
          <span class="font-display text-[20px] leading-none font-bold tabular-nums" :class="wish.done && 'text-sub'">{{ baht(setTotal) }}</span>
        </p>
      </div>
    </article>
  </li>
</template>
