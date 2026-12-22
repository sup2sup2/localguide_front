import { START_LOCATION, createRouter, createWebHistory } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { beginLeave, enterEntry, restoreScroll, saveOnPageHide } from './scrollRestore'

// 각 뷰 파일 경로가 기능 브랜치의 소유 범위다.
// contents: views/contents, posts: views/posts, auth: views/auth, mypage: views/mypage, courses: views/courses, guides: views/guides, payments: views/payments, chat: views/chat
const routes = [
  {
    path: '/',
    name: 'home',
    component: () => import('@/views/contents/HomeView.vue'),
    meta: { title: '' },
  },
  {
    path: '/explore',
    name: 'explore',
    component: () => import('@/views/contents/ExploreView.vue'),
    meta: { title: '둘러보기' },
  },
  {
    path: '/places/:spotId',
    name: 'place-detail',
    component: () => import('@/views/contents/PlaceDetailView.vue'),
    props: true,
    meta: { title: '관광지 정보' },
  },
  {
    path: '/posts/new',
    name: 'post-new',
    component: () => import('@/views/posts/LocalPostEditorView.vue'),
    meta: { title: '노트 쓰기', requiresAuth: true },
  },
  {
    path: '/posts/:postId',
    name: 'post-detail',
    component: () => import('@/views/posts/LocalPostDetailView.vue'),
    props: true,
    meta: { title: '현지인 노트' },
  },
  {
    path: '/posts/:postId/edit',
    name: 'post-edit',
    component: () => import('@/views/posts/LocalPostEditorView.vue'),
    props: true,
    meta: { title: '노트 고치기', requiresAuth: true },
  },
  {
    path: '/login',
    name: 'login',
    component: () => import('@/views/auth/LoginView.vue'),
    meta: { title: '로그인' },
  },
  {
    path: '/signup/agreements',
    name: 'signup-agreements',
    component: () => import('@/views/auth/AgreementsView.vue'),
    meta: { title: '가입 동의' },
  },
  {
    path: '/me',
    name: 'mypage',
    component: () => import('@/views/mypage/MyPageView.vue'),
    meta: { title: '마이페이지', requiresAuth: true },
  },
  {
    path: '/me/verification',
    name: 'verification',
    component: () => import('@/views/mypage/VerificationView.vue'),
    meta: { title: '현지인 인증', requiresAuth: true },
  },
  {
    path: '/me/withdraw',
    name: 'withdraw',
    component: () => import('@/views/mypage/WithdrawView.vue'),
    meta: { title: '회원 탈퇴', requiresAuth: true },
  },
  {
    path: '/courses',
    name: 'courses',
    component: () => import('@/views/courses/CourseListView.vue'),
    meta: { title: '산책 코스', requiresAuth: true },
  },
  {
    path: '/courses/new',
    name: 'course-new',
    component: () => import('@/views/courses/CourseEditorView.vue'),
    meta: { title: '코스 만들기', requiresAuth: true },
  },
  {
    path: '/courses/:courseId',
    name: 'course-detail',
    component: () => import('@/views/courses/CourseDetailView.vue'),
    props: true,
    meta: { title: '코스 보기' },
  },
  {
    path: '/courses/:courseId/edit',
    name: 'course-edit',
    component: () => import('@/views/courses/CourseEditorView.vue'),
    props: true,
    meta: { title: '코스 고치기', requiresAuth: true },
  },
  {
    path: '/guides',
    name: 'guides',
    component: () => import('@/views/guides/GuideListView.vue'),
    meta: { title: '동네 투어' },
  },
  {
    path: '/guides/new',
    name: 'guide-new',
    component: () => import('@/views/guides/GuideEditorView.vue'),
    meta: { title: '투어 열기', requiresAuth: true },
  },
  {
    path: '/guides/:recruitId',
    name: 'guide-detail',
    component: () => import('@/views/guides/GuideDetailView.vue'),
    props: true,
    meta: { title: '동네 투어' },
  },
  {
    path: '/guides/:recruitId/edit',
    name: 'guide-edit',
    component: () => import('@/views/guides/GuideEditorView.vue'),
    props: true,
    meta: { title: '투어 고치기', requiresAuth: true },
  },
  {
    // 토스 결제창이 돌려보내는 주소(components/payments/tossWindow.js)
    path: '/guides/:recruitId/payment/:result(success|fail)',
    name: 'payment-result',
    component: () => import('@/views/payments/PaymentResultView.vue'),
    props: true,
    meta: { title: '참가비 결제', requiresAuth: true },
  },
  {
    path: '/me/payments',
    name: 'payments',
    component: () => import('@/views/payments/PaymentHistoryView.vue'),
    meta: { title: '결제 내역', requiresAuth: true },
  },
  {
    path: '/me/settlements',
    name: 'settlements',
    component: () => import('@/views/payments/SettlementView.vue'),
    meta: { title: '정산 내역', requiresAuth: true },
  },
  {
    path: '/chat',
    name: 'chat',
    component: () => import('@/views/chat/ChatListView.vue'),
    meta: { title: '채팅', requiresAuth: true },
  },
  {
    path: '/chat/:roomId',
    name: 'chat-room',
    component: () => import('@/views/chat/ChatRoomView.vue'),
    props: true,
    meta: { title: '대화', requiresAuth: true },
  },
  {
    // 관리자 여부는 AdminLayout이 확인하고, 관리자일 때만 아래 화면을 그린다
    path: '/admin',
    component: () => import('@/views/admin/AdminLayout.vue'),
    redirect: '/admin/users',
    meta: { requiresAuth: true },
    children: [
      {
        path: 'users',
        name: 'admin-users',
        component: () => import('@/views/admin/AdminUsersView.vue'),
        meta: { title: '회원 관리' },
      },
      {
        path: 'contents',
        name: 'admin-contents',
        component: () => import('@/views/admin/AdminContentsView.vue'),
        meta: { title: '콘텐츠 관리' },
      },
      {
        path: 'tour-sync',
        name: 'admin-tour-sync',
        component: () => import('@/views/admin/AdminTourSyncView.vue'),
        meta: { title: 'TourAPI 동기화' },
      },
    ],
  },
  {
    path: '/:pathMatch(.*)*',
    name: 'not-found',
    component: () => import('@/views/NotFoundView.vue'),
    meta: { title: '페이지를 찾을 수 없음' },
  },
]

function prefersReducedMotion() {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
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
      if (to.hash) return { el: to.hash, behavior: prefersReducedMotion() ? 'auto' : 'smooth' }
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
    await auth.init() // 이미 끝났으면 바로 돌아온다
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
