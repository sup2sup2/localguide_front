<script setup>
import { computed } from 'vue'
import { pageItems } from './pagination'

const props = defineProps({
  /** 현재 쪽(1부터) */
  page: { type: Number, required: true },
  totalPages: { type: Number, required: true },
  label: { type: String, default: '쪽 이동' },
  disabled: { type: Boolean, default: false },
})

const emit = defineEmits(['change'])

const items = computed(() => pageItems(props.page, props.totalPages))

function go(p) {
  if (props.disabled || p < 1 || p > props.totalPages || p === props.page) return
  emit('change', p)
}
</script>

<template>
  <nav v-if="totalPages > 1" class="pager" :aria-label="label">
    <ul class="pager__list">
      <li>
        <button
          type="button"
          class="pager__btn pager__btn--step"
          :disabled="disabled || page <= 1"
          @click="go(page - 1)"
        >
          이전<span class="sr-only"> 쪽</span>
        </button>
      </li>
      <li v-for="it in items" :key="it">
        <span v-if="typeof it === 'string'" class="pager__gap" aria-hidden="true">…</span>
        <button
          v-else
          type="button"
          :class="['pager__btn', { 'is-current': it === page }]"
          :aria-current="it === page ? 'page' : undefined"
          :disabled="disabled && it !== page"
          @click="go(it)"
        >
          <span class="sr-only">{{ it }}쪽</span><span aria-hidden="true">{{ it }}</span>
        </button>
      </li>
      <li>
        <button
          type="button"
          class="pager__btn pager__btn--step"
          :disabled="disabled || page >= totalPages"
          @click="go(page + 1)"
        >
          다음<span class="sr-only"> 쪽</span>
        </button>
      </li>
    </ul>
  </nav>
</template>

<style scoped>
.pager__list {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  align-items: center;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.pager__btn {
  min-width: var(--tap);
  min-height: var(--tap);
  padding: 0 10px;
  border: 1px solid var(--c-line-strong);
  border-radius: var(--r-sm);
  background: var(--c-white);
  color: var(--c-ink);
  font-weight: 500;
}

.pager__btn:hover:not(:disabled) {
  border-color: var(--c-pine);
  color: var(--c-pine);
}

.pager__btn.is-current {
  background: var(--c-pine);
  border-color: var(--c-pine);
  color: var(--c-white);
  font-weight: 700;
  cursor: default;
}

.pager__btn--step {
  padding: 0 14px;
}

.pager__btn:disabled:not(.is-current) {
  opacity: 0.45;
  cursor: not-allowed;
}

.pager__gap {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 28px;
  color: var(--c-muted);
}
</style>
