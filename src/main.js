import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import router from './router'
import { useAuthStore } from './stores/auth'
import { trackKeyboardUse } from './utils/keyboardUse'

import './styles/tokens.css'
import './styles/base.css'

const app = createApp(App)
const pinia = createPinia()
app.use(pinia) // 라우터 가드가 스토어를 쓰므로 라우터보다 먼저
app.use(router)

const auth = useAuthStore()
auth.init() // refresh 1회 → /users/me. 실패는 비로그인

trackKeyboardUse()
app.mount('#app')

// OAuth 로그인 성공으로 /?login=success 에 도착하면, 확인이 끝난 뒤 쿼리를 지우고
// 로그인 전 위치(있으면)로 보낸다.
Promise.all([router.isReady(), auth.init()])
  .then(() => {
    const route = router.currentRoute.value
    if (route.query.login !== 'success') return
    const saved = auth.isLoggedIn ? auth.consumeLoginRedirect() : null
    if (saved) return router.replace(saved)
    const query = { ...route.query }
    delete query.login
    return router.replace({ path: route.path, query, hash: route.hash })
  })
  .catch((e) => {
    // 첫 이동 실패나 쿼리 정리 실패는 화면 사용에 지장이 없으므로 기록만 남긴다
    console.error('[masil] 시작 처리 실패', e)
  })
