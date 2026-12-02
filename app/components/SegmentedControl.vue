<script setup lang="ts" generic="T extends string | number">
defineProps<{
  options: { value: T, label: string }[]
  label: string
}>()
const model = defineModel<T>({ required: true })
</script>

<template>
  <div
    role="radiogroup"
    :aria-label="label"
    class="inline-flex w-full gap-1 rounded-full bg-fill p-1 sm:w-auto"
  >
    <button
      v-for="o in options"
      :key="o.value"
      type="button"
      role="radio"
      :aria-checked="model === o.value"
      class="flex-1 whitespace-nowrap min-h-9 rounded-full px-5 text-[15px] font-medium transition active:scale-[0.97] sm:flex-none"
      :class="model === o.value
        ? 'bg-ink text-bg'
        : 'text-sub hover:bg-card/50 hover:text-ink'"
      @click="model = o.value"
    >
      {{ o.label }}
    </button>
  </div>
</template>
