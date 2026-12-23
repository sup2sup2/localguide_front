import { START_LOCATION, createRouter, createWebHistory } from 'vue-router'
import { getAccessToken, onAccessTokenChange } from '@/api/token'
import { useAuthStore } from '@/stores/auth'
import { beginLeave, enterEntry, restoreScroll, saveOnPageHide } from './scrollRestore'
import { lazyView } from './viewLoad'

// 각 뷰 파일 경로가 기능 브랜치의 소유 범위다.
// contents: views/contents, posts: views/posts, auth: views/auth, mypage: views/mypage, courses: views/courses, guides: views/guides, payments: views/payments, chat: views/chat
const routes = [
  {
    path: '/',
    name: 'home',
    component: lazyView(() => import('@/views/contents/HomeView.vue')),
    meta: { title: '' },
  },
  {
    path: '/explore',
    name: 'explore',
    component: lazyView(() => import('@/views/contents/ExploreView.vue')),
    meta: { title: '둘러보기' },
  },
  {
    path: '/places/:spotId',
    name: 'place-detail',
    component: lazyView(() => import('@/views/contents/PlaceDetailView.vue')),
    props: true,
    meta: { title: '관광지 정보' },
  },
  {
    path: '/posts/new',
    name: 'post-new',
    component: lazyView(() => import('@/views/posts/LocalPostEditorView.vue')),
    meta: { title: '노트 쓰기', requiresAuth: true },
  },
  {
    path: '/posts/:postId',
    name: 'post-detail',
    component: lazyView(() => import('@/views/posts/LocalPostDetailView.vue')),
    props: true,
    meta: { title: '현지인 노트' },
  },
  {
    path: '/posts/:postId/edit',
    name: 'post-edit',
    component: lazyView(() => import('@/views/posts/LocalPostEditorView.vue')),
    props: true,
    meta: { title: '노트 고치기', requiresAuth: true },
  },
  {
    path: '/login',
    name: 'login',
    component: lazyView(() => import('@/views/auth/LoginView.vue')),
    meta: { title: '로그인' },
  },
  {
    path: '/signup/agreements',
    name: 'signup-agreements',
    component: lazyView(() => import('@/views/auth/AgreementsView.vue')),
    meta: { title: '가입 동의' },
  },
  {
    path: '/me',
    name: 'mypage',
    component: lazyView(() => import('@/views/mypage/MyPageView.vue')),
    meta: { title: '마이페이지', requiresAuth: true },
  },
  {
    path: '/me/verification',
    name: 'verification',
    component: lazyView(() => import('@/views/mypage/VerificationView.vue')),
    meta: { title: '현지인 인증', requiresAuth: true },
  },
  {
    path: '/me/withdraw',
    name: 'withdraw',
    component: lazyView(() => import('@/views/mypage/WithdrawView.vue')),
    meta: { title: '회원 탈퇴', requiresAuth: true },
  },
  {
    path: '/courses',
    name: 'courses',
    component: lazyView(() => import('@/views/courses/NoteListView.vue')),
    meta: { title: '마실 코스' },
  },
  {
    path: '/courses/new',
    name: 'course-new',
    component: lazyView(() => import('@/views/courses/CourseEditorView.vue')),
    meta: { title: '코스 만들기', requiresAuth: true },
  },
  {
    path: '/courses/:courseId',
    name: 'course-detail',
    component: lazyView(() => import('@/views/courses/CourseDetailView.vue')),
    props: true,
    meta: { title: '코스 보기' },
  },
  {
    path: '/courses/:courseId/edit',
    name: 'course-edit',
    component: lazyView(() => import('@/views/courses/CourseEditorView.vue')),
    props: true,
    meta: { title: '코스 고치기', requiresAuth: true },
  },
  {
    path: '/guides',
    name: 'guides',
    component: lazyView(() => import('@/views/guides/GuideListView.vue')),
    meta: { title: '동네 투어' },
  },
  {
    path: '/guides/new',
    name: 'guide-new',
    component: lazyView(() => import('@/views/guides/GuideEditorView.vue')),
    meta: { title: '투어 열기', requiresAuth: true },
  },
  {
    path: '/guides/:recruitId',
    name: 'guide-detail',
    component: lazyView(() => import('@/views/guides/GuideDetailView.vue')),
    props: true,
    meta: { title: '동네 투어' },
  },
  {
    path: '/guides/:recruitId/edit',
    name: 'guide-edit',
    component: lazyView(() => import('@/views/guides/GuideEditorView.vue')),
    props: true,
    meta: { title: '투어 고치기', requiresAuth: true },
  },
  {
    // 토스 결제창이 돌려보내는 주소(components/payments/tossWindow.js)
    path: '/guides/:recruitId/payment/:result(success|fail)',
    name: 'payment-result',
    component: lazyView(() => import('@/views/payments/PaymentResultView.vue')),
    props: true,
    meta: { title: '참가비 결제', requiresAuth: true },
  },
  {
    path: '/me/payments',
    name: 'payments',
    component: lazyView(() => import('@/views/payments/PaymentHistoryView.vue')),
    meta: { title: '결제 내역', requiresAuth: true },
  },
  {
    path: '/me/settlements',
    name: 'settlements',
    component: lazyView(() => import('@/views/payments/SettlementView.vue')),
    meta: { title: '정산 내역', requiresAuth: true },
  },
  {
    path: '/chat',
    name: 'chat',
    component: lazyView(() => import('@/views/chat/ChatListView.vue')),
    meta: { title: '채팅', requiresAuth: true },
  },
  {
    path: '/chat/:roomId',
    name: 'chat-room',
    component: lazyView(() => import('@/views/chat/ChatRoomView.vue')),
    props: true,
    meta: { title: '대화', requiresAuth: true },
  },
  {
    // 관리자 여부는 AdminLayout이 확인하고, 관리자일 때만 아래 화면을 그린다
    path: '/admin',
    component: lazyView(() => import('@/views/admin/AdminLayout.vue')),
    redirect: '/admin/users',
    meta: { requiresAuth: true },
    children: [
      {
        path: 'users',
        name: 'admin-users',
        component: lazyView(() => import('@/views/admin/AdminUsersView.vue')),
        meta: { title: '회원 관리' },
      },
      {
        path: 'contents',
        name: 'admin-contents',
        component: lazyView(() => import('@/views/admin/AdminContentsView.vue')),
        meta: { title: '콘텐츠 관리' },
      },
      {
        path: 'tour-sync',
        name: 'admin-tour-sync',
        component: lazyView(() => import('@/views/admin/AdminTourSyncView.vue')),
        meta: { title: 'TourAPI 동기화' },
      },
    ],
  },
  {
    path: '/:pathMatch(.*)*',
    name: 'not-found',
    component: lazyView(() => import('@/views/NotFoundView.vue')),
    meta: { title: '페이지를 찾을 수 없음' },
  },
]

/** 해시로 옮길 때 그 자리 위에 남기는 여백(px) */
const HASH_GAP = 24

function prefersReducedMotion() {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
}

/**
 * 로그인 확인이 끝나기 전에 화면 파일을 미리 받는다. 회원인 것을 안 때(access 토큰이 생긴 때)부터 받아
 * 내 정보 요청과 겹친다. 처음부터 받으면 비회원이 쓰지 않을 파일 때문에 로그인 화면이 늦어진다.
 * 실패는 알리지 않는다. 실제로 옮길 때 다시 받고, 또 실패하면 그때 ViewLoadNotice가 안내한다.
 * @param {import('vue-router').RouteLocationNormalized} to
 * @returns {() => void} 그만 기다리는 함수
 */
function preloadForMember(to) {
  const preload = (token) => {
    if (!token) return
    for (const { components } of to.matched) {
      const load = components?.default
      if (typeof load === 'function') load().catch(() => {})
    }
  }
  preload(getAccessToken())
  return onAccessTokenChange(preload)
}

/**
 * 라우터를 만든다. 앱은 아래 기본 인스턴스를 쓰고, 테스트는 memory history로 새로 만든다.
 * @param {import('vue-router').RouterHistory} [history]
 */
export function createAppRouter(history = createWebHistory(import.meta.env.BASE_URL)) {
  const router = createRouter({
    history,
    routes,
    scrollBehavior(to, from, savedPosition) {
      // 뒤로·앞으로: 내용이 그려진 뒤 옮겨야 하므로 restoreScroll이 맡는다.
      // 지금 주소로 다시 가려던 것(to === from)은 화면이 바뀐 것이 아니다.
      const position = to === from ? null : enterEntry(to.fullPath, savedPosition)
      if (position) {
        restoreScroll(position)
        return false
      }
      if (to.hash) {
        // 다른 화면에서 왔으면 앞 화면의 위치에서부터 훑어 내려가지 않고 바로 그 자리를 보인다
        const jump = to.path !== from.path || prefersReducedMotion()
        return { el: to.hash, top: HASH_GAP, behavior: jump ? 'auto' : 'smooth' }
      }
      // 같은 화면에서 쿼리만 바뀌면(필터, 페이지 등) 스크롤을 유지한다.
      if (to.path === from.path) return false
      return { top: 0 }
    },
  })

  // 위치를 되돌리는 중에 떠나면 원래 위치를 남긴다(scrollRestore.js)
  router.beforeEach(() => beginLeave())
  window.addEventListener('pagehide', saveOnPageHide)

  router.beforeEach(async (to) => {
    if (!to.meta.requiresAuth) return true
    const auth = useAuthStore()
    if (!auth.ready) {
      const stop = preloadForMember(to)
      await auth.init()
      stop()
    }
    if (!auth.isLoggedIn) {
      return { path: '/login', query: { redirect: to.fullPath } }
    }
    return true
  })

  router.afterEach((to, from, failure) => {
    // 이동을 취소했거나 같은 화면에서 쿼리·hash만 바뀌면(본문 바로가기 등) 지금 제목을 그대로 둔다.
    if (failure || (from !== START_LOCATION && to.path === from.path)) return
    const title = to.meta.title
    document.title = title ? `${title} | Masil` : 'Masil - 천천히 걸어야 보이는 동네'
  })

  return router
}

const router = createAppRouter()

export default router
