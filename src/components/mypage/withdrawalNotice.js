// 탈퇴 완료 안내를 홈에서 한 번만 보여 주기 위한 표시.
// 탈퇴 화면이 표시를 남기고, 홈 화면이 consumeWithdrawalNotice()로 꺼내 쓰고 지운다.

const KEY = 'masil-withdrawn'

function store() {
  try {
    return typeof sessionStorage !== 'undefined' ? sessionStorage : null
  } catch {
    return null
  }
}

/** 탈퇴가 끝났다고 표시한다. */
export function markWithdrawn() {
  try {
    store()?.setItem(KEY, '1')
  } catch {
    // 저장소를 못 쓰면 안내만 건너뛴다
  }
}

/**
 * 탈퇴 완료 표시가 있으면 지우고 true를 돌려준다(한 번만 true).
 * @returns {boolean}
 */
export function consumeWithdrawalNotice() {
  const s = store()
  if (!s) return false
  try {
    const v = s.getItem(KEY)
    s.removeItem(KEY)
    return v === '1'
  } catch {
    return false
  }
}
