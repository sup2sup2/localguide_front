import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

// 백엔드(local 프로필)는 127.0.0.1:8080에만 바인딩되고 CORS를 열지 않는다.
// 그래서 브라우저는 반드시 http://localhost:5173 으로 접속하고, API는 이 프록시로 같은 출처처럼 보낸다.
const BACKEND = 'http://127.0.0.1:8080'

// changeOrigin: false 를 유지하는 이유
// - 백엔드는 refresh, logout, agreements 요청의 Origin 헤더를 요청 Host(스킴·호스트·포트)와 비교한다.
//   changeOrigin: true 이면 Host가 127.0.0.1:8080 으로 바뀌어 Origin(localhost:5173)과 달라지고 403 INVALID_ORIGIN 이 난다.
// - 웹소켓(/ws-stomp)도 같은 출처만 허용하므로 Host를 그대로 넘겨야 한다.
// - OAuth 리다이렉트 주소(redirect_uri, 콜백 뒤 303 Location)를 서버가 Host 기준으로 만들 때도
//   localhost:5173 이 유지되어야 브라우저가 프런트로 돌아온다.
const proxied = { target: BACKEND, changeOrigin: false }

export default defineConfig({
  plugins: [vue()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    host: 'localhost',
    port: 5173,
    strictPort: true,
    proxy: {
      '/api': proxied,
      // OAuth 시작과 콜백 경로만 프록시한다.
      // '/login' 전체를 넘기면 프런트 라우트인 /login, /login?error=oauth 가 백엔드로 가 버린다.
      '/oauth2/authorization': proxied,
      '/login/oauth2/code': proxied,
      '/ws-stomp': { ...proxied, ws: true },
    },
  },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.js', 'tests/**/*.test.js'],
  },
})
