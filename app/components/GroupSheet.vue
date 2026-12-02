<script setup lang="ts">
// A set or a pick, opened: every part (or option) as a card of its own, with its own picture,
// price and shop links.
import type { Wish } from '~/composables/useWishes'

const props = defineProps<{ group: Wish }>()
const emit = defineEmits<{
  close: [], edit: [], add: [],
  toggle: [w: Wish], editItem: [w: Wish], remove: [w: Wish], setImage: [w: Wish, image: string],
}>()

const { childrenOf, categoryOf, tagOf } = useWishes()
const { rates } = useRates()
const kids = computed(() => childrenOf(props.group.id))
const isPick = computed(() => props.group.kind === 'pick')
/** Options cheapest first; parts in the order they were added */
const list = computed(() => isPick.value
  ? [...kids.value].sort((a, b) => (priceThb(a, rates.value) ?? Infinity) - (priceThb(b, rates.value) ?? Infinity))
  : kids.value)
const total = computed(() => kids.value.reduce((a, w) => a + (priceThb(w, rates.value) ?? 0), 0))
const picked = computed(() => isPick.value ? kids.value.find(k => k.done) : undefined)
const range = computed(() => {
  const p = kids.value.map(k => priceThb(k, rates.value) ?? 0).filter(Boolean)
  if (!p.length) return ''
  const lo = Math.min(...p)
  const hi = Math.max(...p)
  return lo === hi ? baht(lo) : `${baht(lo)} – ${baht(hi)}`
})
const cat = computed(() => categoryOf(props.group))
const plan = computed(() => tagOf(props.group))
</script>

<template>
  <div class="flex flex-col">
    <div class="sticky top-0 z-10 -mx-4 mb-4 flex items-start gap-3 bg-bg/90 py-3 pr-3 pl-5 backdrop-blur-xl lg:-top-5 lg:-mx-7 lg:-mt-5 lg:pt-5 lg:pr-5 lg:pl-7">
      <div class="min-w-0 flex-1">
        <p class="text-[13px] font-medium text-sub">
          {{ [isPick ? 'เลือกอย่างใดอย่างหนึ่ง' : 'ชุด', cat?.name, plan?.label].filter(Boolean).join(' · ') }}
        </p>
        <h2 class="font-display text-[24px] leading-tight font-bold break-words">{{ group.name }}</h2>
        <p class="mt-1 flex flex-wrap items-baseline gap-x-2">
          <template v-if="isPick">
            <span class="text-[13px] text-sub">{{ picked ? `เลือก ${picked.name}` : 'ช่วงราคา' }}</span>
            <span class="font-display text-[20px] font-bold tabular-nums">{{ picked ? baht(priceThb(picked, rates) ?? 0) : range || 'ยังไม่ใส่ราคา' }}</span>
          </template>
          <template v-else>
            <span class="text-[13px] text-sub">รวมทั้งชุด</span>
            <span class="font-display text-[20px] font-bold tabular-nums">{{ total ? baht(total) : 'ยังไม่ใส่ราคา' }}</span>
          </template>
        </p>
        <p v-if="group.note" class="mt-1 text-[14px] text-sub">{{ group.note }}</p>
      </div>
      <div class="flex shrink-0 items-center gap-1.5">
        <button type="button" class="min-h-10 rounded-full px-4 text-[14px] font-medium text-link transition hover:bg-link/10" @click="emit('edit')">แก้ไข</button>
        <button type="button" class="hidden min-h-10 items-center gap-1 rounded-full bg-accent px-4 text-[14px] font-semibold text-on-accent transition hover:brightness-105 active:scale-95 sm:inline-flex" @click="emit('add')">
          <svg viewBox="0 0 16 16" class="size-3.5 fill-none stroke-current stroke-2" aria-hidden="true"><path d="M8 3v10M3 8h10" stroke-linecap="round" /></svg>
          {{ isPick ? 'เพิ่มตัวเลือก' : 'เพิ่มชิ้น' }}
        </button>
        <button type="button" class="grid size-11 place-items-center rounded-full bg-fill transition hover:bg-line active:scale-90" aria-label="ปิด" @click="emit('close')">
          <svg viewBox="0 0 16 16" class="size-4 fill-none stroke-current stroke-2" aria-hidden="true"><path d="M3.5 3.5l9 9M12.5 3.5l-9 9" stroke-linecap="round" /></svg>
        </button>
      </div>
    </div>

    <ul class="grid grid-cols-2 items-start gap-3 sm:grid-cols-3 lg:gap-4">
      <WishTag
        v-for="k in list"
        :key="k.id"
        :wish="k"
        :category="cat"
        :children="[]"
        :option="isPick"
        :class="picked && picked !== k && 'opacity-55'"
        @toggle="emit('toggle', k)"
        @edit="emit('editItem', k)"
        @remove="emit('remove', k)"
        @set-image="emit('setImage', k, $event)"
      />
      <li>
        <button
          type="button"
          class="grid min-h-28 w-full place-items-center rounded-[22px] border-2 border-dashed border-line text-[14px] font-medium text-sub transition hover:border-sub hover:text-ink"
          @click="emit('add')"
        >
          + {{ isPick ? 'เพิ่มตัวเลือก' : 'เพิ่มชิ้นในชุด' }}
        </button>
      </li>
    </ul>
  </div>
</template>
