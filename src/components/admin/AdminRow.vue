<script setup>
// 관리 목록의 한 줄. 왼쪽에 제목·태그·설명, 오른쪽에 작업 버튼을 두고 좁으면 버튼이 아래로 내려간다.
</script>

<template>
  <li class="row">
    <div class="row__main">
      <p class="row__head"><slot name="head" /></p>
      <p class="row__meta"><slot /></p>
    </div>
    <div class="row__actions"><slot name="actions" /></div>
  </li>
</template>

<style scoped>
.row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px 16px;
  padding: 14px 0;
  border-bottom: 1px solid var(--c-line);
}

.row__main {
  flex: 1 1 260px;
  min-width: 0;
}

.row__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 8px;
  font-weight: 700;
}

.row__meta {
  display: flex;
  flex-wrap: wrap;
  gap: 2px 14px;
  font-size: var(--fs-sub);
  color: var(--c-muted);
}

.row__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
</style>
