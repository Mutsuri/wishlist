<script setup lang="ts">
defineProps<{ title: string }>()
const emit = defineEmits<{ close: [] }>()
</script>

<template>
  <div class="sticky top-0 z-10 -mx-4 mb-3 flex items-center justify-between bg-bg/90 py-3 pr-3 pl-5 backdrop-blur-xl lg:-top-5 lg:-mx-7 lg:-mt-5 lg:pr-5 lg:pl-7">
    <span class="font-display text-[21px] font-bold">{{ title }}</span>
    <button type="button" class="grid size-11 place-items-center rounded-full bg-fill transition hover:bg-line active:scale-90" aria-label="ปิด" @click="emit('close')">
      <svg viewBox="0 0 16 16" class="size-4 fill-none stroke-current stroke-2" aria-hidden="true"><path d="M3.5 3.5l9 9M12.5 3.5l-9 9" stroke-linecap="round" /></svg>
    </button>
  </div>
</template>
