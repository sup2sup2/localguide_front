<script setup>
// 쓰던 글이 있는 채 로그아웃됐을 때의 안내. 이 탭에서 로그인하러 가면 글이 사라지므로,
// 다른 탭에서 같은 계정으로 로그인한 뒤 이어서 쓸 수 있게 "로그인 다시 확인"을 함께 둔다.
import { computed, ref } from 'vue'
import { useRoute } from 'vue-router'
import { messageOf } from '@/api/errors'
import { useAuthStore } from '@/stores/auth'
import BaseButton from '@/components/common/BaseButton.vue'

const props = defineProps({
  /** 이 화면이 보낸 요청의 오류. 계정이 바뀌어 거절된 것(ACCOUNT_CHANGED)이면 보내지 않았다고 알린다 */
  error: { type: Object, default: null },
  /** 처음 보일 안내. 쓰던 글이 없는 화면은 맞는 문구로 바꾼다 */
  message: {
    type: String,
    default:
      '로그아웃돼 지금은 보낼 수 없어요. 다른 탭에서 같은 계정으로 로그인한 뒤 다시 확인하면 이어서 보낼 수 있어요.',
  },
  /** 이미 보낸 요청이 처리됐을 수 있을 때의 주의. 어떤 이유를 보이든 뒤에 붙인다 */
  caution: { type: String, default: '' },
  /** 쓰던 글이 없는 화면인지. 계정이 바뀌었을 때 글을 복사해 두라고 하지 않는다 */
  viewOnly: { type: Boolean, default: false },
})

const auth = useAuthStore()
const route = useRoute()
const loginTo = computed(() => ({ path: '/login', query: { redirect: route.fullPath } }))

const checking = ref(false)
const checkError = ref(null)

const isChanged = (e) => e?.code === 'ACCOUNT_CHANGED'

/** 계정이 바뀌었을 때의 안내. 다른 요청이나 다시 확인으로 알게 됐으면 이 화면의 요청이 어떻게 됐는지는 말하지 않는다 */
function changedText() {
  const refused = isChanged(props.error)
  if (refused && !props.viewOnly) return messageOf(props.error)
  const why = refused ? '이 브라우저에서 다른 계정으로 로그인해 요청을 보내지 않았어요.' : messageOf('ACCOUNT_SWITCHED')
  if (props.caution) return why
  return props.viewOnly
    ? `${why} 새로고침하면 지금 로그인한 계정으로 열려요.`
    : `${why} 쓰던 내용이 있으면 복사해 두고, 새로고침한 뒤 다시 해 주세요.`
}

const reason = computed(() => {
  if (isChanged(checkError.value) || (!checkError.value && (isChanged(props.error) || isChanged(auth.signedOutError)))) {
    return changedText()
  }
  if (checkError.value?.status === 401) return '아직 로그인되지 않았어요. 다른 탭에서 같은 계정으로 로그인한 뒤 다시 확인해 주세요.'
  if (checkError.value) return messageOf(checkError.value)
  return props.message
})
const text = computed(() => [reason.value, props.caution].filter(Boolean).join(' '))

async function recheck() {
  if (checking.value) return
  checking.value = true
  try {
    await auth.recheck()
    checkError.value = null
  } catch (e) {
    checkError.value = e
  } finally {
    checking.value = false
  }
}
</script>

<template>
  <div class="signed-out" role="alert">
    <p class="signed-out__text">{{ text }}</p>
    <div class="signed-out__actions">
      <BaseButton variant="secondary" size="sm" :loading="checking" @click="recheck">로그인 다시 확인</BaseButton>
      <BaseButton variant="ghost" size="sm" :to="loginTo">로그인하기</BaseButton>
    </div>
  </div>
</template>

<style scoped>
.signed-out {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 12px;
  padding: 12px 16px;
  border-radius: var(--r-md);
  background: var(--c-tag-local-bg);
  color: var(--c-ink);
  font-size: var(--fs-sub);
}

.signed-out__text {
  flex: 1 1 240px;
}

.signed-out__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}
</style>
