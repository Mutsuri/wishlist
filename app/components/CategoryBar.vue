<script setup lang="ts">
import type { Category } from '~/composables/useWishes'

/** '' = all, NO_CATEGORY = uncategorized, otherwise a category id */
const props = defineProps<{ categories: Category[], uncategorized: boolean }>()
const model = defineModel<string>({ required: true })
const emit = defineEmits<{ manage: [] }>()

const chips = computed(() => [
  { id: '', name: 'ทุกหมวด', color: '' },
  ...props.categories.map(c => ({ id: c.id, name: c.name, color: CATEGORY_COLORS[c.color] as string })),
  ...(props.uncategorized && props.categories.length ? [{ id: NO_CATEGORY, name: 'ไม่มีหมวด', color: '' }] : []),
])
</script>

<template>
  <nav aria-label="หมวด" class="no-scrollbar flex gap-1 overflow-x-auto lg:flex-wrap">
    <button
      v-for="c in chips"
      :key="c.id"
      type="button"
      :aria-pressed="model === c.id"
      class="flex min-h-10 shrink-0 items-center gap-2 rounded-full px-3.5 text-[15px] font-medium transition active:scale-95"
      :class="model === c.id ? 'bg-card text-ink ring-2 ring-ink ring-inset' : 'text-sub hover:bg-fill hover:text-ink'"
      @click="model = c.id"
    >
      <!-- Same eyelet as on the tags -->
      <span v-if="c.color" class="size-3 rounded-full border-[3px]" :style="{ borderColor: c.color }" aria-hidden="true" />
      <span class="max-w-48 truncate">{{ c.name }}</span>
    </button>
    <button type="button" class="min-h-10 shrink-0 rounded-full px-3.5 text-[15px] font-medium text-link transition hover:bg-fill" @click="emit('manage')">
      {{ categories.length ? 'จัดการหมวด' : '+ สร้างหมวด' }}
    </button>
  </nav>
</template>
