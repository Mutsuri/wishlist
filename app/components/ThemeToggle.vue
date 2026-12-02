<script setup lang="ts">
// One button: it shows the theme you'd switch to.
const theme = useTheme()
const label = computed(() => theme.value === 'dark' ? 'เปลี่ยนเป็นโหมดสว่าง' : 'เปลี่ยนเป็นโหมดมืด')
</script>

<template>
  <button
    type="button"
    :aria-label="label"
    :title="label"
    class="grid size-10 shrink-0 place-items-center rounded-full text-sub transition hover:bg-fill hover:text-ink active:scale-90"
    @click="theme = theme === 'dark' ? 'light' : 'dark'"
  >
    <!-- sun -->
    <svg v-if="theme === 'dark'" viewBox="0 0 20 20" class="size-[18px] fill-none stroke-current stroke-[1.6]" aria-hidden="true">
      <circle cx="10" cy="10" r="3.2" />
      <path d="M10 2.5v1.8M10 15.7v1.8M2.5 10h1.8M15.7 10h1.8M4.7 4.7l1.3 1.3M14 14l1.3 1.3M4.7 15.3L6 14M14 6l1.3-1.3" stroke-linecap="round" />
    </svg>
    <!-- moon -->
    <svg v-else viewBox="0 0 20 20" class="size-[18px] fill-none stroke-current stroke-[1.6]" aria-hidden="true">
      <path d="M16 12.3A6.5 6.5 0 0 1 7.7 4a6.5 6.5 0 1 0 8.3 8.3z" stroke-linejoin="round" />
    </svg>
  </button>
</template>
