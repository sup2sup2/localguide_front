<template>
  <footer class="app-footer">
    <div class="container app-footer__inner">
      <p class="app-footer__brand">Masil <span class="muted">동네한바퀴</span></p>
      <p class="app-footer__meta">
        관광 정보 출처: 한국관광공사 TourAPI
      </p>
      <p class="app-footer__meta">
        <!-- 개인정보처리방침 화면이 생기면 링크로 바꾼다 -->
        <span>개인정보처리방침 (준비 중)</span>
      </p>
    </div>
  </footer>
</template>

<style scoped>
.app-footer {
  border-top: 1px solid var(--c-line);
  background: var(--c-white);
}

.app-footer__inner {
  padding-block: 28px 36px;
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 6px 24px;
  font-size: var(--fs-small);
  color: var(--c-muted);
}

.app-footer__brand {
  font-family: var(--font-title);
  font-weight: 700;
  font-size: 18px;
  color: var(--c-pine);
  margin-right: auto;
}

.app-footer__brand .muted {
  font-family: var(--font-body);
  font-weight: 400;
  font-size: var(--fs-small);
  margin-left: 6px;
}
</style>
