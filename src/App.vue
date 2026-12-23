<script setup>
import { nextTick, onBeforeUnmount, ref } from 'vue'
import { START_LOCATION, useRouter } from 'vue-router'
import AppHeader from '@/components/layout/AppHeader.vue'
import AppFooter from '@/components/layout/AppFooter.vue'
import ChatFab from '@/components/layout/ChatFab.vue'
import ViewLoadNotice from '@/components/layout/ViewLoadNotice.vue'
import { useViewLoad } from '@/router/viewLoad'
import { useChatStore } from '@/stores/chat'

const router = useRouter()
const mainEl = ref(null)

// 화면을 옮기면 보조기기·키보드 사용자가 새 본문부터 읽도록 main으로 포커스를 옮긴다.
// - 첫 진입은 옮기지 않는다(브라우저 기본 위치 유지).
// - 같은 path에서 쿼리·hash만 바뀌면(필터, 페이지 변경 등) 옮기지 않는다.
// - 이동이 실패·취소되면 옮기지 않는다.
const stopFocusHook = router.afterEach((to, from, failure) => {
  if (failure || from === START_LOCATION || to.path === from.path) return
  nextTick(() => {
    mainEl.value?.focus({ preventScroll: true })
  })
})
onBeforeUnmount(stopFocusHook)

// 주소에 #main을 남기면 방문 기록이 겹쳐 뒤로 가기가 어긋난다. 포커스와 화면 위치만 옮긴다
function skipToMain() {
  mainEl.value.focus({ preventScroll: true })
  mainEl.value.scrollIntoView()
}

// 화면 파일을 받지 못하면 안내와 다시 시도를 보인다
const viewLoad = useViewLoad(router)

// 로그인 상태에 따라 채팅 실시간 연결과 방 목록(헤더 안 읽음 배지)을 시작·종료한다
onBeforeUnmount(useChatStore().bindToAuth())
</script>

<template>
  <a class="skip-link" href="#main" @click.prevent="skipToMain">본문으로 건너뛰기</a>
  <div class="app-shell">
    <AppHeader />
    <main id="main" ref="mainEl" class="app-main" tabindex="-1">
      <ViewLoadNotice :load="viewLoad" />
      <RouterView />
    </main>
    <AppFooter />
    <ChatFab />
  </div>
</template>

<style>
.app-shell {
  min-height: 100vh;
  min-height: 100svh; /* 휴대폰에서 주소창 높이만큼 넘치지 않게 한다 */
  display: flex;
  flex-direction: column;
}

.app-main {
  flex: 1 0 auto;
}

/* 화면 파일이나 내용을 불러오는 동안에는 바닥글을 숨긴다. 내용이 오면서 보이던 바닥글이 밀려 내려가지 않게 한다.
   자리는 남겨 문서 높이와 보던 위치가 바뀌지 않게 한다. :has()가 없는 브라우저에서는 늘 보인다 */
.app-main:not(:has(> *)) + .app-footer,
.app-main:has(.loading-block) + .app-footer {
  visibility: hidden;
}

/* 화면 이동 때 main에 프로그램으로 포커스를 옮기므로 본문 전체에 링을 그리지 않는다 */
.app-main:focus,
.app-main:focus-visible {
  outline: none;
  box-shadow: none;
}

.skip-link {
  position: absolute;
  left: 16px;
  top: -100px;
  z-index: 100;
  padding: 10px 16px;
  border-radius: var(--r-sm);
  background: var(--c-pine);
  color: var(--c-white);
  font-weight: 700;
  text-decoration: none;
}

.skip-link:focus {
  top: 12px;
  color: var(--c-white);
}
</style>
