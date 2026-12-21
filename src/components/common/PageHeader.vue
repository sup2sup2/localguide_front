<script setup>
defineProps({
  title: { type: String, required: true },
  /** 제목 아래 보조문(선택) */
  description: { type: String, default: '' },
  /** 제목 태그. 화면 제목은 기본 h1 */
  as: { type: String, default: 'h1' },
})
</script>

<template>
  <div class="page-header">
    <div class="page-header__text">
      <component :is="as" class="page-header__title">{{ title }}</component>
      <p v-if="description || $slots.description" class="page-header__desc">
        <slot name="description">{{ description }}</slot>
      </p>
    </div>
    <div v-if="$slots.actions" class="page-header__actions">
      <slot name="actions" />
    </div>
  </div>
</template>

<style scoped>
.page-header {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 14px 20px;
}

.page-header__text {
  min-width: 0;
}

.page-header__title {
  font-family: var(--font-title);
  font-weight: 700;
  font-size: clamp(26px, 3.4vw, 34px);
  line-height: 1.3;
  letter-spacing: -0.5px;
}

.page-header__desc {
  margin-top: 8px;
  font-size: 16px;
  color: var(--c-muted);
  max-width: 560px;
}

.page-header__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
</style>
