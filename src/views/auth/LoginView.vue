<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { getProviders } from '@/api/auth'
import { useAuthStore, safeRedirect } from '@/stores/auth'
import { isInAppBrowser } from '@/utils/inAppBrowser'
import ProviderButton from '@/components/auth/ProviderButton.vue'
import ErrorNotice from '@/components/common/ErrorNotice.vue'
import LoadingBlock from '@/components/common/LoadingBlock.vue'
import PageHeader from '@/components/common/PageHeader.vue'

// 화면에 그릴 수 있는 제공자. 서버가 준 목록 중 이 둘만 보여 준다.
const KNOWN = ['kakao', 'google']

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()

const providers = ref([])
const loading = ref(true)
const loadError = ref(null)
/** 공급자로 이동 중인 제공자 id. 페이지를 떠나기 전 중복 클릭을 막는다 */
const leavingTo = ref(null)

// Google은 앱 안에서 열린 웹 화면의 로그인을 막는다. 잘못 알아볼 수 있으므로 버튼은 막지 않고 알리기만 한다.
const googleNotice = computed(() =>
  isInAppBrowser()
    ? `이 앱 안에서는 Google 로그인이 막힐 수 있어요. 막히면 Chrome이나 Safari 같은 브라우저에서 열${
        providers.value.includes('kakao') ? '거나 카카오로 로그인해' : '어'
      } 주세요.`
    : '',
)

const oauthFailed = computed(() => route.query.error === 'oauth')

/** 쿼리 redirect의 첫 문자열 값 */
const redirectQuery = computed(() => {
  const v = route.query.redirect
  const first = Array.isArray(v) ? v[0] : v
  return typeof first === 'string' ? first : ''
})

/** 로그인 상태가 정해지기 전이거나 이미 로그인해 다른 화면으로 옮기는 중이면 버튼을 그리지 않는다 */
const waitingAuth = computed(() => !auth.ready || auth.isLoggedIn)

/**
 * 이미 로그인한 회원을 보낼 곳. 로그인 화면 자신(/login...)으로 돌아오는 값이면 홈으로 보낸다.
 * @param {string} redirect
 */
function afterLoginTarget(redirect) {
  const target = safeRedirect(redirect || '/')
  return /^\/login(?:[/?#]|$)/i.test(target) ? '/' : target
}

let alive = true

// 다시 시도하는 동안에는 오류 상자를 남겨 두고(진행 중 표시), 성공하면 지운다.
async function loadProviders() {
  loading.value = true
  try {
    const list = await getProviders()
    if (!alive) return
    const received = Array.isArray(list) ? list.map((p) => String(p).toLowerCase()) : []
    providers.value = received.filter((p, i) => KNOWN.includes(p) && received.indexOf(p) === i)
    loadError.value = null
  } catch (e) {
    if (alive) loadError.value = e
  } finally {
    if (alive) loading.value = false
  }
}

function choose(provider) {
  if (leavingTo.value) return
  leavingTo.value = provider
  auth.startLogin(provider, redirectQuery.value || undefined)
}

// 공급자 화면에서 뒤로 가기로 돌아오면(bfcache) 버튼을 다시 쓸 수 있게 하고, 로그인을 마치고 온 것인지 확인한다.
// 되살아난 화면은 로그인하러 떠나기 전 상태라 스스로는 알 수 없다.
async function onPageShow(e) {
  if (!e.persisted) return
  leavingTo.value = null
  if (auth.isLoggedIn) return
  try {
    await auth.recheck()
  } catch (error) {
    // 다른 회원으로 로그인했으면 앞 회원의 내용이 남은 문서를 버리고 새로 연다. 그 밖에는 로그인하지 않은 것으로 둔다
    if (error?.code === 'ACCOUNT_CHANGED' && !leavingTo.value) window.location.reload()
    return
  }
  // 그사이 다른 화면으로 갔거나 다시 로그인하러 떠나는 중이면 끼어들지 않는다
  if (alive && !leavingTo.value && auth.isLoggedIn) router.replace(afterLoginTarget(redirectQuery.value))
}

// 취소하거나 실패하면 서버가 redirect 없이 /login?error=oauth로 보낸다. 떠날 때 보관한 주소를 되찾아 쿼리에 다시 넣는다
async function restoreRedirect() {
  if (!oauthFailed.value || redirectQuery.value) return
  const saved = auth.consumeLoginRedirect()
  if (saved && saved !== '/') await router.replace({ query: { ...route.query, redirect: saved } })
}

onMounted(async () => {
  window.addEventListener('pageshow', onPageShow)
  loadProviders()
  await restoreRedirect()
  await auth.init()
  if (alive && auth.isLoggedIn) {
    router.replace(afterLoginTarget(redirectQuery.value))
  }
})

onBeforeUnmount(() => {
  alive = false
  window.removeEventListener('pageshow', onPageShow)
})
</script>

<template>
  <div class="login">
    <div class="container login__inner">
      <section class="login__card">
        <PageHeader
          title="로그인"
          description="카카오나 Google 계정으로 시작해요. 처음이라면 같은 버튼으로 가입까지 이어져요."
        />

        <ErrorNotice v-if="oauthFailed" class="login__alert" message="로그인하지 못했어요. 다시 시도해 주세요." />

        <div class="login__providers" :aria-busy="loading || waitingAuth ? 'true' : undefined">
          <ErrorNotice
            v-if="loadError"
            :error="loadError"
            retry
            :retrying="loading"
            @retry="loadProviders"
          />
          <LoadingBlock v-else-if="loading || waitingAuth" :lines="2" label="로그인 방법을 불러오는 중" />
          <p v-else-if="providers.length === 0" class="login__empty">
            지금 쓸 수 있는 로그인 방법이 없어요. 잠시 뒤 다시 들어와 주세요.
          </p>
          <ul v-else class="login__list">
            <li v-for="p in providers" :key="p">
              <ProviderButton
                :provider="p"
                :busy="leavingTo === p"
                :disabled="leavingTo !== null && leavingTo !== p"
                :aria-describedby="p === 'google' && googleNotice ? 'login-google-notice' : undefined"
                @select="choose"
              />
              <p v-if="p === 'google' && googleNotice" id="login-google-notice" class="login__in-app">{{ googleNotice }}</p>
            </li>
          </ul>
        </div>

        <p class="login__note">
          로그인하면 마실 코스를 저장하고, 동네 인증을 하고, 다른 회원과 대화할 수 있어요.
        </p>
      </section>
    </div>
  </div>
</template>

<style scoped>
.login {
  background: var(--c-sage);
}

.login__inner {
  padding-block: 64px 88px;
  display: flex;
  justify-content: center;
}

.login__card {
  width: 100%;
  max-width: 440px;
  padding: 36px 32px;
  border-radius: var(--r-xl);
  background: var(--c-white);
}

.login__alert {
  margin-top: 20px;
}

.login__providers {
  margin-top: 28px;
}

.login__list {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.login__in-app {
  margin-top: 8px;
  font-size: var(--fs-sub);
  color: var(--c-muted);
}

.login__empty {
  color: var(--c-muted);
}

.login__note {
  margin-top: 28px;
  padding-top: 18px;
  border-top: 1px solid var(--c-line);
  font-size: var(--fs-sub);
  color: var(--c-muted);
}

@media (max-width: 640px) {
  .login__inner {
    padding-block: 32px 56px;
  }
  .login__card {
    padding: 28px 20px;
  }
}
</style>
