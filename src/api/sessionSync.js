// 같은 브라우저의 다른 탭에 로그아웃을 알린다.
// 메시지에는 회원 ID만 넣는다. 토큰은 넣지 않고, 저장소에도 아무것도 남기지 않는다.
// 받은 탭은 자기 회원과 같을 때만 로그아웃한다(다른 계정으로 로그인한 탭은 그대로 둔다).

const CHANNEL = 'masil-session'

/**
 * @param {(userId: string) => void} onLogout 다른 탭에서 그 회원이 로그아웃하거나 탈퇴했을 때. 이 탭이 보낸 것은 오지 않는다
 * @returns {{announceLogout: (userId: string) => void, close: () => void}}
 */
export function openSessionChannel(onLogout) {
  // 지원하지 않는 브라우저에서는 이 탭만 로그아웃된다
  const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel(CHANNEL) : null
  if (channel) {
    channel.onmessage = ({ data }) => {
      if (data?.type === 'logout' && data.userId) onLogout(String(data.userId))
    }
  }
  return {
    announceLogout: (userId) => channel?.postMessage({ type: 'logout', userId: String(userId) }),
    close: () => channel?.close(),
  }
}
