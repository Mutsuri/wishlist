<script setup lang="ts">
// "⋯" button with a small list of actions. Teleported so cards can't clip it.
const props = defineProps<{ label: string, actions: { id: string, label: string, danger?: boolean }[] }>()
const emit = defineEmits<{ pick: [id: string] }>()

const open = ref(false)
const button = ref<HTMLButtonElement>()
const menu = ref<HTMLElement>()
const pos = ref<Record<string, string>>({})

async function show() {
  const r = button.value!.getBoundingClientRect()
  const height = props.actions.length * 44 + 12
  const upward = innerHeight - r.bottom < height + 20
  pos.value = {
    right: `${Math.max(12, document.documentElement.clientWidth - r.right)}px`,
    ...(upward ? { bottom: `${innerHeight - r.top + 6}px` } : { top: `${r.bottom + 6}px` }),
  }
  open.value = true
  await nextTick()
  menu.value?.querySelector('button')?.focus()
}
function hide(refocus = false) {
  open.value = false
  if (refocus) button.value?.focus()
}
function pick(id: string) {
  hide(true)
  emit('pick', id)
}
function move(d: number) {
  const list = [...menu.value?.querySelectorAll('button') ?? []]
  const i = list.indexOf(document.activeElement as HTMLButtonElement)
  list[(i + d + list.length) % list.length]?.focus()
}
function onDown(e: PointerEvent) {
  const t = e.target as Node
  if (!button.value?.contains(t) && !menu.value?.contains(t)) hide()
}
const close = () => hide()
watch(open, (v) => {
  const m = v ? 'addEventListener' : 'removeEventListener'
  document[m]('pointerdown', onDown as EventListener)
  document[m]('scroll', close, true)
  window[m]('resize', close)
})
onBeforeUnmount(close)
onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onDown)
  document.removeEventListener('scroll', close, true)
  window.removeEventListener('resize', close)
})
</script>

<template>
  <button
    ref="button"
    type="button"
    aria-haspopup="menu"
    :aria-expanded="open"
    :aria-label="label"
    class="grid size-10 place-items-center rounded-full text-sub transition hover:bg-fill hover:text-ink active:scale-90"
    @click="open ? hide() : show()"
  >
    <svg viewBox="0 0 20 20" class="size-5 fill-current" aria-hidden="true"><circle cx="4.5" cy="10" r="1.6" /><circle cx="10" cy="10" r="1.6" /><circle cx="15.5" cy="10" r="1.6" /></svg>
  </button>
  <Teleport to="body">
    <Transition
      enter-active-class="transition duration-150 ease-out"
      enter-from-class="opacity-0 scale-95"
      leave-active-class="transition duration-100 ease-in"
      leave-to-class="opacity-0 scale-95"
    >
      <div
        v-if="open"
        ref="menu"
        role="menu"
        :aria-label="label"
        :style="pos"
        class="fixed z-[60] min-w-[200px] rounded-2xl bg-card p-1.5 font-sans text-ink shadow-[0_10px_40px_rgb(0_0_0/0.18)] ring-1 ring-line"
        @keydown.down.prevent="move(1)"
        @keydown.up.prevent="move(-1)"
        @keydown.esc.stop.prevent="hide(true)"
        @keydown.tab="hide()"
      >
        <button
          v-for="a in actions"
          :key="a.id"
          type="button"
          role="menuitem"
          class="flex min-h-11 w-full items-center rounded-xl px-3 text-left text-[15px] outline-none"
          :class="a.danger ? 'text-red hover:bg-red/10 focus-visible:bg-red/10' : 'hover:bg-fill focus-visible:bg-fill'"
          @click="pick(a.id)"
        >
          {{ a.label }}
        </button>
      </div>
    </Transition>
  </Teleport>
</template>
