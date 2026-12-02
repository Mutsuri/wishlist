<script setup lang="ts">
// Categories as tiles, each tinted its own color: rename in place, recolor, delete.
// The last tile makes a new one.
import type { CategoryColor } from '~/composables/useWishes'

const emit = defineEmits<{ close: [], created: [id: string] }>()
const { items, categories, addCategory, updateCategory, removeCategory, nextColor } = useWishes()

/** What's in each category: how many, and a few names to recognise it by */
const contents = computed(() => {
  const m: Record<string, string[]> = {}
  for (const w of items.value) if (w.cat && !w.parent) (m[w.cat] ??= []).push(w.name)
  return m
})
const countOf = (id: string) => items.value.filter(w => w.cat === id).length

const openColor = ref<string | null>(null)
const confirmDelete = ref<string | null>(null)
const adding = ref(false)
const newName = ref('')
const newColor = ref<CategoryColor>(nextColor())
const newEl = ref<HTMLInputElement>()

async function startAdding() {
  adding.value = true
  newColor.value = nextColor()
  await nextTick()
  newEl.value?.focus()
}
defineExpose({ focus: startAdding })

function create() {
  const name = newName.value.trim()
  if (!name) { newEl.value?.focus(); return }
  const c = addCategory(name, newColor.value)
  newName.value = ''
  newColor.value = nextColor()
  emit('created', c.id)
}
function rename(id: string, e: Event) {
  const v = (e.target as HTMLInputElement).value.trim()
  if (v) updateCategory(id, { name: v })
  else (e.target as HTMLInputElement).value = categories.value.find(c => c.id === id)?.name ?? ''
}
const tint = (color: CategoryColor, pct: number) => `color-mix(in oklab, ${CATEGORY_COLORS[color]} ${pct}%, var(--c-card))`
</script>

<template>
  <div class="flex flex-col">
    <SheetHeader title="หมวด" @close="emit('close')" />
    <p class="-mt-1 mb-4 text-[14px] text-sub">
      {{ categories.length ? `${categories.length} หมวด · กดที่ชื่อเพื่อเปลี่ยน กดจุดสีเพื่อเปลี่ยนสี` : 'แยกของเป็นกลุ่ม เช่น คอมพิวเตอร์ ของแต่งห้อง' }}
    </p>

    <ul class="grid grid-cols-2 gap-2.5 sm:gap-3">
      <li
        v-for="c in categories"
        :key="c.id"
        class="relative flex min-h-[132px] flex-col overflow-hidden rounded-[22px] border p-4 transition"
        :style="{ background: tint(c.color, 9), borderColor: tint(c.color, 22) }"
      >
        <!-- Deleting asks first, over the tile -->
        <div v-if="confirmDelete === c.id" class="flex flex-1 flex-col justify-between gap-3">
          <p class="text-[15px] font-semibold">
            ลบหมวด “{{ c.name }}”?
            <span class="mt-0.5 block text-[13px] font-normal text-sub">
              {{ countOf(c.id) ? `ของ ${countOf(c.id)} ชิ้นจะกลายเป็นไม่มีหมวด ของไม่หาย` : 'ยังไม่มีของในหมวดนี้' }}
            </span>
          </p>
          <div class="flex gap-2">
            <button type="button" class="min-h-10 flex-1 rounded-full bg-card text-[14px] font-medium transition hover:bg-fill" @click="confirmDelete = null">ยกเลิก</button>
            <button type="button" class="min-h-10 flex-1 rounded-full bg-red text-[14px] font-semibold text-white transition hover:brightness-105 active:scale-95" @click="removeCategory(c.id); confirmDelete = null">ลบหมวด</button>
          </div>
        </div>

        <template v-else>
          <div class="flex items-center gap-2">
            <button
              type="button"
              class="size-6 shrink-0 rounded-full ring-2 ring-offset-2 transition hover:scale-110 active:scale-90"
              :class="openColor === c.id ? 'ring-ink/30' : 'ring-transparent'"
              :style="{ background: CATEGORY_COLORS[c.color], '--tw-ring-offset-color': tint(c.color, 9) }"
              :aria-label="`เปลี่ยนสีหมวด ${c.name}`"
              :aria-expanded="openColor === c.id"
              title="เปลี่ยนสี"
              @click="openColor = openColor === c.id ? null : c.id"
            />
            <span class="flex-1" />
            <span class="rounded-full bg-card/80 px-2.5 py-1 text-[12.5px] font-semibold tabular-nums">{{ countOf(c.id) }} ชิ้น</span>
            <button
              type="button"
              class="grid size-8 shrink-0 place-items-center rounded-full text-sub transition hover:bg-red/10 hover:text-red active:scale-90"
              :aria-label="`ลบหมวด ${c.name}`"
              title="ลบหมวด"
              @click="confirmDelete = c.id"
            >
              <svg viewBox="0 0 20 20" class="size-4 fill-none stroke-current stroke-[1.6]" aria-hidden="true"><path d="M4 6h12M8 6V4.5h4V6M5.5 6l.8 10h7.4l.8-10" stroke-linecap="round" stroke-linejoin="round" /></svg>
            </button>
          </div>

          <input
            :id="`cm-name-${c.id}`"
            :value="c.name"
            class="mt-3 -ml-1.5 min-w-0 rounded-lg bg-transparent px-1.5 py-0.5 font-display text-[20px] font-bold outline-none transition hover:bg-card/60 focus:bg-card"
            maxlength="40"
            :aria-label="`ชื่อหมวด ${c.name}`"
            autocomplete="off"
            @change="rename(c.id, $event)"
            @keydown.enter.prevent="($event.target as HTMLInputElement).blur()"
          >
          <p class="mt-1 line-clamp-2 text-[13px] leading-snug text-sub">
            {{ contents[c.id]?.length ? contents[c.id]!.slice(0, 3).join(' · ') + (contents[c.id]!.length > 3 ? ' …' : '') : 'ยังไม่มีของ' }}
          </p>

          <div v-if="openColor === c.id" class="mt-3 rounded-2xl bg-card p-2.5">
            <ColorDots :model-value="c.color" @update:model-value="updateCategory(c.id, { color: $event }); openColor = null" />
          </div>
        </template>
      </li>

      <!-- New category -->
      <li class="min-h-[132px]">
        <form
          v-if="adding"
          class="flex h-full flex-col gap-3 rounded-[22px] border p-4"
          :style="{ background: tint(newColor, 9), borderColor: tint(newColor, 30) }"
          @submit.prevent="create"
        >
          <input
            id="cm-new"
            ref="newEl"
            v-model="newName"
            class="min-w-0 rounded-xl bg-card px-3 py-2.5 text-[16px] font-semibold outline-none placeholder:font-normal placeholder:text-sub/60"
            maxlength="40"
            placeholder="ชื่อหมวด เช่น ของแต่งห้อง"
            autocomplete="off"
            @keydown.esc.stop="adding = false"
          >
          <ColorDots v-model="newColor" />
          <div class="mt-auto flex gap-2">
            <button type="button" class="min-h-10 flex-1 rounded-full bg-card text-[14px] font-medium transition hover:bg-fill" @click="adding = false; newName = ''">ปิด</button>
            <button type="submit" class="min-h-10 flex-1 rounded-full bg-accent text-[14px] font-semibold text-on-accent transition enabled:hover:brightness-105 enabled:active:scale-95 disabled:opacity-50" :disabled="!newName.trim()">เพิ่มหมวด</button>
          </div>
        </form>
        <button
          v-else
          type="button"
          class="flex size-full min-h-[132px] flex-col items-center justify-center gap-2 rounded-[22px] border-2 border-dashed border-line text-sub transition hover:border-sub hover:text-ink"
          @click="startAdding"
        >
          <span class="grid size-10 place-items-center rounded-full bg-fill">
            <svg viewBox="0 0 16 16" class="size-4 fill-none stroke-current stroke-2" aria-hidden="true"><path d="M8 3v10M3 8h10" stroke-linecap="round" /></svg>
          </span>
          <span class="text-[14px] font-medium">หมวดใหม่</span>
        </button>
      </li>
    </ul>
  </div>
</template>
