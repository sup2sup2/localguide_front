<script setup>
// 홈(/). 큰 제목과 탈퇴 안내만 여기 두고, 검색과 목록은 ExploreView가 맡는다.
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { consumeWithdrawalNotice } from '@/components/mypage/withdrawalNotice'
import ExploreView from './ExploreView.vue'

// 탈퇴 완료 안내: 알림 영역(role=status)은 처음부터 두고, 보조기기가 영역을 등록한 뒤
// 잠시 있다가 내용을 채워야 바뀐 내용으로 읽힌다(마운트 직후 바로 채우면 놓치는 경우가 있다).
const NOTICE_DELAY_MS = 200
const withdrawn = ref(false)
let noticeTimer = null
const title = ref(null)

async function closeNotice() {
  withdrawn.value = false
  await nextTick()
  // 닫기 버튼이 사라져 잃은 포커스를 화면 제목으로 옮긴다
  title.value?.focus({ preventScroll: true })
}

onMounted(() => {
  if (consumeWithdrawalNotice()) {
    noticeTimer = setTimeout(() => {
      noticeTimer = null
      withdrawn.value = true
    }, NOTICE_DELAY_MS)
  }
})

onBeforeUnmount(() => {
  if (noticeTimer) clearTimeout(noticeTimer)
})
</script>

<template>
  <div class="home">
    <div class="container home__notice-wrap" role="status">
      <div v-if="withdrawn" class="home__notice">
        <p>탈퇴가 끝났어요. 그동안 Masil을 이용해 주셔서 고마워요.</p>
        <button type="button" class="home__notice-close" @click="closeNotice">
          <span class="sr-only">안내 닫기</span>
          <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
            <path d="M3 3l10 10M13 3L3 13" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
          </svg>
        </button>
      </div>
    </div>

    <ExploreView>
      <template #head>
        <div class="hero">
          <h1 ref="title" class="hero__title" tabindex="-1">천천히 걸어야<br />보이는 동네가 있어요</h1>
          <p class="hero__desc">현지인이 직접 걸어 보고 남긴 산책 노트와 관광공사의 공식 정보를 함께 찾아보세요.</p>
        </div>
      </template>
    </ExploreView>
  </div>
</template>

<style scoped>
.home__notice {
  margin-top: 12px;
  margin-bottom: 12px;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 8px 10px 16px;
  border-radius: var(--r-md);
  background: var(--c-tag-local-bg);
  color: var(--c-ink);
}

.home__notice p {
  flex: 1 1 auto;
}

.home__notice-close {
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: var(--tap);
  height: var(--tap);
  border: 0;
  border-radius: var(--r-sm);
  background: transparent;
  color: var(--c-ink);
}

.home__notice-close:hover {
  background: rgba(34, 48, 43, 0.08);
}

.hero {
  flex: 1 1 460px;
  min-width: 0;
}

.hero__title {
  font-size: clamp(32px, 5.2vw, 50px);
  line-height: 1.3;
  letter-spacing: -1px;
}

.hero__desc {
  margin-top: 16px;
  max-width: 460px;
  font-size: 17px;
  color: var(--c-muted);
}
</style>
