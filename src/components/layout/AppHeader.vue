<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { useChatBadgeStore } from '@/stores/chatBadge'
import logoUrl from '@/assets/logo.svg'

const props = defineProps({
  /** 채팅 안 읽음 수. 주지 않으면 chatBadge 스토어 값을 쓴다 */
  unread: { type: Number, default: null },
})

const auth = useAuthStore()
const badge = useChatBadgeStore()
const route = useRoute()
const router = useRouter()

const unreadCount = computed(() => (props.unread ?? badge.unread) || 0)
const unreadText = computed(() => (unreadCount.value > 99 ? '99+' : String(unreadCount.value)))

const navItems = [
  {
    to: '/',
    label: '홈',
    match: (p) => p === '/' || ['/explore', '/places'].some((base) => p.startsWith(base)),
  },
  { to: '/courses', label: '마실 코스', match: (p) => ['/courses', '/posts'].some((base) => p.startsWith(base)) },
  { to: '/guides', label: '동네 투어', match: (p) => p.startsWith('/guides') },
  { to: '/chat', label: '채팅', match: (p) => p.startsWith('/chat'), badge: true },
]

function isCurrent(item) {
  // 없는 주소(/coursesabc, /courses/1/x 등)에서는 어느 메뉴도 현재 화면이 아니다
  return route.name !== 'not-found' && item.match(route.path)
}

// 닉네임 메뉴 (disclosure 패턴: 버튼의 aria-expanded + aria-controls, 목록은 일반 링크·버튼)
const menuOpen = ref(false)
const menuRoot = ref(null)
const menuButton = ref(null)
const menuFirst = ref(null)

async function toggleMenu() {
  menuOpen.value = !menuOpen.value
  if (menuOpen.value) {
    await nextTick()
    menuFirst.value?.$el?.focus?.()
  }
}

function closeMenu({ focusButton = false } = {}) {
  if (!menuOpen.value) return
  menuOpen.value = false
  if (focusButton) menuButton.value?.focus()
}

function onDocPointer(e) {
  if (menuOpen.value && menuRoot.value && !menuRoot.value.contains(e.target)) closeMenu()
}

function onMenuKeydown(e) {
  if (e.key === 'Escape') {
    e.stopPropagation()
    closeMenu({ focusButton: true })
  }
}

function onMenuFocusOut(e) {
  if (menuOpen.value && menuRoot.value && e.relatedTarget && !menuRoot.value.contains(e.relatedTarget)) {
    closeMenu()
  }
}

watch(() => route.fullPath, () => closeMenu())

onMounted(() => document.addEventListener('pointerdown', onDocPointer))
onBeforeUnmount(() => document.removeEventListener('pointerdown', onDocPointer))

const loginLink = ref(null)

// 로그아웃하면 로컬 상태가 바로 비워져 메뉴 버튼이 사라진다. 포커스가 body로 빠지지 않게
// - 회원 전용 화면이면 '/'로 옮긴다(App.vue가 화면 이동 때 main으로 포커스를 옮김).
// - 그 밖에는 새로 나타난 로그인 링크로 포커스를 옮긴다.
// 서버 로그아웃 응답은 그 뒤에 기다린다.
async function onLogout() {
  menuOpen.value = false
  const done = auth.logout() // 첫 await 전에 로컬 상태를 비운다
  if (route.meta.requiresAuth) {
    router.replace('/')
  } else {
    await nextTick()
    loginLink.value?.$el?.focus?.()
  }
  await done
}

// 로그인 뒤 돌아올 주소. OAuth 완료 표시(login=success)는 다시 들고 가지 않는다.
const loginTo = computed(() => {
  if (route.name === 'login' || route.name === 'not-found') return '/login'
  const query = { ...route.query }
  delete query.login
  const here = router.resolve({ path: route.path, query, hash: route.hash }).fullPath
  if (here === '/') return '/login'
  return { path: '/login', query: { redirect: here } }
})
</script>

<template>
  <header class="app-header">
    <div class="container app-header__inner">
      <RouterLink to="/" class="app-header__logo">
        <img :src="logoUrl" alt="Masil" width="112" height="44" />
      </RouterLink>

      <nav class="app-header__nav" aria-label="주 메뉴">
        <RouterLink
          v-for="item in navItems"
          :key="item.to"
          :to="item.to"
          class="app-header__link"
          :class="{ 'is-current': isCurrent(item) }"
          :aria-current="isCurrent(item) ? 'page' : undefined"
        >
          {{ item.label }}
          <template v-if="item.badge && auth.isLoggedIn && unreadCount > 0">
            <span class="app-header__badge" aria-hidden="true">{{ unreadText }}</span>
            <span class="sr-only">, 안 읽은 메시지 {{ unreadText }}개</span>
          </template>
        </RouterLink>
      </nav>

      <div class="app-header__side">
        <!-- 로그인 확인 전에는 같은 자리를 비워 두어 버튼이 바뀌며 깜빡이지 않게 한다 -->
        <span v-if="!auth.ready" class="app-header__placeholder" aria-hidden="true"></span>

        <RouterLink v-else-if="!auth.isLoggedIn" ref="loginLink" :to="loginTo" class="app-header__login">
          로그인
        </RouterLink>

        <div v-else ref="menuRoot" class="user-menu" @keydown="onMenuKeydown" @focusout="onMenuFocusOut">
          <button
            ref="menuButton"
            type="button"
            class="user-menu__button"
            :aria-expanded="menuOpen ? 'true' : 'false'"
            aria-controls="user-menu-list"
            @click="toggleMenu"
          >
            <span class="user-menu__avatar" aria-hidden="true">{{ (auth.user?.nickname || '회').slice(0, 1) }}</span>
            <span class="user-menu__name">{{ auth.user?.nickname || '회원' }}</span>
            <span class="sr-only">님 메뉴</span>
            <svg class="user-menu__caret" width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
              <path d="M2 4l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.6" />
            </svg>
          </button>
          <ul v-show="menuOpen" id="user-menu-list" class="user-menu__list">
            <li>
              <!-- 이미 /me면 주소가 바뀌지 않으므로 누를 때도 닫는다 -->
              <RouterLink ref="menuFirst" to="/me" class="user-menu__item" @click="closeMenu({ focusButton: true })">
                마이페이지
              </RouterLink>
            </li>
            <li>
              <button type="button" class="user-menu__item" @click="onLogout">로그아웃</button>
            </li>
          </ul>
        </div>
      </div>
    </div>
  </header>
</template>

<style scoped>
.app-header {
  background: var(--c-white);
}

.app-header__inner {
  padding-block: 16px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px 28px;
}

.app-header__logo {
  display: inline-flex;
  align-items: center;
  min-height: var(--tap);
  border-radius: var(--r-sm);
}

.app-header__nav {
  position: relative; /* 가로로 넘칠 때 안쪽 .sr-only가 문서 폭을 늘리지 않게 한다 */
  display: flex;
  flex-wrap: wrap;
  gap: 4px 22px;
  font-weight: 500;
}

.app-header__link {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-width: 2em; /* 한 글자 메뉴(홈)도 두 글자 메뉴만큼 넓혀 누르기 쉽게 한다 */
  min-height: var(--tap);
  padding: 6px 0;
  color: var(--c-ink);
  text-decoration: none;
  border-bottom: 2px solid transparent;
}

.app-header__link:hover {
  color: var(--c-pine);
}

.app-header__link.is-current {
  color: var(--c-pine);
  font-weight: 700;
  border-bottom-color: var(--c-pine);
}

.app-header__badge {
  background: var(--c-mustard);
  color: var(--c-ink);
  border-radius: var(--r-sm);
  padding: 0 7px;
  font-size: 12px;
  font-weight: 700;
  line-height: 20px;
}

.app-header__side {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 8px;
}

.app-header__placeholder {
  display: inline-block;
  width: 84px;
  height: var(--tap);
}

.app-header__login {
  display: inline-flex;
  align-items: center;
  min-height: var(--tap);
  padding: 0 20px;
  background: var(--c-pine);
  color: var(--c-white);
  border-radius: var(--r-sm);
  text-decoration: none;
  font-weight: 700;
}

.app-header__login:hover {
  background: var(--c-pine-dark);
  color: var(--c-white);
}

.user-menu {
  position: relative;
}

.user-menu__button {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: var(--tap);
  padding: 0 10px 0 6px;
  border: 1px solid var(--c-line);
  border-radius: var(--r-sm);
  background: var(--c-white);
  color: var(--c-ink);
  font-weight: 500;
}

.user-menu__button:hover {
  border-color: var(--c-pine);
}

.user-menu__avatar {
  width: 30px;
  height: 30px;
  border-radius: 50%;
  background: var(--c-tint-4);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-weight: 700;
  font-size: 13px;
}

.user-menu__name {
  max-width: 10em;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.user-menu__list {
  position: absolute;
  right: 0;
  top: calc(100% + 6px);
  z-index: 20;
  min-width: 160px;
  margin: 0;
  padding: 6px;
  list-style: none;
  background: var(--c-white);
  border: 1px solid var(--c-line);
  border-radius: var(--r-md);
  box-shadow: 0 6px 18px rgba(34, 48, 43, 0.08);
}

.user-menu__item {
  display: flex;
  align-items: center;
  width: 100%;
  min-height: var(--tap);
  padding: 0 12px;
  border: 0;
  border-radius: 8px;
  background: none;
  color: var(--c-ink);
  text-align: left;
  text-decoration: none;
}

.user-menu__item:hover {
  background: var(--c-sage);
  color: var(--c-ink);
}

.user-menu__item:disabled {
  color: var(--c-muted);
  cursor: progress;
}

/* 좁은 화면에서는 로고 옆에 남는 만큼만 닉네임을 보여 계정 버튼이 아래 줄로 떨어지지 않게 한다 */
@media (max-width: 800px) {
  .user-menu,
  .user-menu__name {
    min-width: 0;
  }

  .user-menu__button {
    max-width: 100%;
  }

  .user-menu__avatar,
  .user-menu__caret {
    flex: none;
  }
}

@media (max-width: 640px) {
  .app-header__inner {
    padding-block: 10px 4px;
    column-gap: 12px;
  }

  .app-header__logo img {
    width: 92px;
    height: auto;
  }

  .app-header__side {
    flex: 1 1 0;
    min-width: 84px; /* 로그인 버튼의 폭. 크게 확대해 이만큼도 안 남을 때만 아래 줄로 내린다 */
    justify-content: flex-end;
  }

  /* 메뉴는 로고·로그인 아래 줄로 내려 한 줄에 놓는다 */
  .app-header__nav {
    order: 3;
    /* 가로 스크롤 상자가 포커스 링(5px)을 자르지 않게 안쪽을 넓히고 자리는 그대로 둔다 */
    width: calc(100% + 10px);
    margin: -5px;
    padding: 5px;
    gap: 0 20px;
    overflow-x: auto;
    flex-wrap: nowrap;
    white-space: nowrap;
  }
}

/* 메뉴가 로고 옆에 놓이는 가장 좁은 폭: 닉네임이 길거나 채팅 배지가 붙어도 한 줄에 놓는다 */
@media (min-width: 641px) and (max-width: 800px) {
  .app-header__inner {
    flex-wrap: nowrap;
    column-gap: 16px;
  }

  .app-header__logo,
  .app-header__nav {
    flex: none;
  }

  .app-header__nav {
    column-gap: 14px;
  }

  .app-header__side {
    min-width: 0;
  }
}

/* 아주 좁은 화면(320 안팎): 채팅 배지("99+"까지)가 붙어도 한 줄에 들어가게 사이를 줄인다 */
@media (max-width: 350px) {
  .app-header__nav {
    gap: 0 10px;
    justify-content: space-between;
  }

  .app-header__badge {
    padding: 0 5px;
  }
}
</style>
