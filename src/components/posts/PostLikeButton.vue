<script setup>
// 좋아요. 서버가 부를 때마다 누르기와 취소를 바꾸므로, 응답이 올 때까지 다시 보내지 않고 응답 값으로 맞춘다.
// 로그인하지 않았으면 로그인 화면으로 가는 링크가 된다.
import { computed, ref } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import { togglePostLike } from '@/api/localPosts'
import { useAuthStore } from '@/stores/auth'
import ErrorNotice from '@/components/common/ErrorNotice.vue'

const props = defineProps({
  postId: { type: String, required: true },
  liked: { type: Boolean, default: false },
  likeCount: { type: Number, default: 0 },
})

const emit = defineEmits(['change'])

const auth = useAuthStore()
const route = useRoute()
const busy = ref(false)
const error = ref(null)

const attrs = computed(() =>
  auth.isLoggedIn
    ? { type: 'button', 'aria-pressed': String(props.liked), 'aria-busy': busy.value ? 'true' : undefined, onClick: toggle }
    : { to: { path: '/login', query: { redirect: route.fullPath } } },
)

async function toggle() {
  if (busy.value) return
  busy.value = true
  error.value = null
  try {
    const { liked, likeCount } = await togglePostLike(props.postId)
    emit('change', { liked, likeCount })
  } catch (e) {
    error.value = e
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="like">
    <component :is="auth.isLoggedIn ? 'button' : RouterLink" v-bind="attrs" :class="['like__button', { 'is-on': liked }]">
      <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
        <path
          d="M10 17S2.5 12.6 2.5 7.4A4 4 0 0 1 10 5.4a4 4 0 0 1 7.5 2C17.5 12.6 10 17 10 17z"
          :fill="liked ? 'currentColor' : 'none'"
          stroke="currentColor"
          stroke-width="1.7"
          stroke-linejoin="round"
        />
      </svg>
      <span>좋아요 {{ likeCount.toLocaleString('ko-KR') }}</span>
      <span v-if="!auth.isLoggedIn" class="sr-only">(로그인하면 누를 수 있어요)</span>
    </component>
    <ErrorNotice v-if="error" class="like__error" :error="error" />
  </div>
</template>

<style scoped>
.like__button {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 48px;
  padding: 0 20px;
  border: 1.5px solid var(--c-pine);
  border-radius: var(--r-pill);
  background: var(--c-white);
  color: var(--c-pine);
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  text-decoration: none;
  transition: background-color var(--t-fast), color var(--t-fast);
}

.like__button:hover {
  background: var(--c-sage);
  color: var(--c-pine-dark);
}

.like__button.is-on {
  background: var(--c-pine);
  color: var(--c-white);
}

.like__button.is-on:hover {
  background: var(--c-pine-dark);
}

.like__error {
  margin-top: 12px;
}
</style>
