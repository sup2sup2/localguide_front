<script setup>
// 목록의 사진 자리에 사진이 없음을 알린다(없거나 받지 못한 경우). 배경색과 크기는 부모가 정한다.
// 목록마다 되풀이되므로 보조기기에는 읽히지 않게 한다.
</script>

<template>
  <span class="no-photo" aria-hidden="true">
    <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round">
      <rect x="3" y="4.5" width="18" height="15" rx="2.5" />
      <circle cx="8.5" cy="9.5" r="1.5" />
      <path d="M3.5 17l5-4.5 3.5 3 3.5-3.5 5 4.5" stroke-linecap="round" />
    </svg>
    사진 없음
  </span>
</template>

<style scoped>
.no-photo {
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
  color: var(--c-muted); /* 틴트 바탕(--c-tint-1, --c-tint-local) 대비 5:1 이상 */
  font-size: var(--fs-small);
  line-height: 1.4;
}
</style>
