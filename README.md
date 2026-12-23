# Masil 프런트엔드

동네한바퀴(Masil) 웹 프런트엔드. Vite + Vue 3(JavaScript, `<script setup>`), vue-router, pinia, axios.
디자인은 6안 "산책 노트"를 따른다(`src/styles/tokens.css`).

## 실행

Node.js `^22.22.2 || ^24.15.0 || >=26.0.0`이 필요하다(`package.json`의 `engines`).
vite 8만 보면 `^20.19.0 || >=22.12.0`이지만, 테스트 도구(jsdom 31, vitest 5)가 더 높은 버전을 요구한다.

1. 백엔드를 `127.0.0.1:8080`에서 실행한다(백엔드 저장소 README 참고).
2. 프런트:

   ```bash
   npm install
   npm run dev
   ```

3. 브라우저는 **반드시 `http://localhost:5173`** 으로 연다.
   다른 주소(예: `127.0.0.1:5173`)로 열면 OAuth 콜백 뒤 돌아오는 주소, 쿠키, Origin 검사가 어긋나
   로그인이 이어지지 않을 수 있다.

백엔드가 꺼져 있어도 화면은 뜬다. 시작할 때 보내는 refresh가 실패하면 비로그인 상태로 처리한다.

## 프록시 (vite.config.js)

백엔드는 CORS를 열지 않으므로 dev 서버가 같은 출처처럼 프록시한다.

| 경로 | 비고 |
|---|---|
| `/api` | REST API (`/api/v1/...`) |
| `/oauth2/authorization` | 소셜 로그인 시작 |
| `/login/oauth2/code` | 소셜 로그인 콜백 |
| `/ws-stomp` | 채팅 STOMP(WebSocket, `ws: true`) |

- **`changeOrigin: false`를 유지한다.** 백엔드는 Origin 헤더를 요청 Host와 비교하고, WebSocket도 같은 출처만 받는다.
  `true`로 바꾸면 Host가 `127.0.0.1:8080`이 되어 Origin 검사에 걸린다.
- **`/login` 전체를 프록시하지 않는다.** `/login`, `/login?error=oauth`는 프런트 라우트다.

## 스크립트

| 명령 | 내용 |
|---|---|
| `npm run dev` | 개발 서버 (`localhost:5173`) |
| `npm run build` | 배포용 빌드 (`dist/`) |
| `npm run preview` | 빌드 결과 미리보기 |
| `npm run lint` | ESLint (flat config, eslint-plugin-vue) |
| `npm run test` | Vitest (jsdom) |

`npm run test`는 `scripts/run-vitest.mjs`를 거쳐 vitest를 실행한다. Windows에서 소문자 드라이브 경로(`c:/...`)로 실행하면 vitest가 두 번 올라가 "failed to find the runner"로 실패하므로, 래퍼가 실제 경로로 바로잡는다. vitest를 직접 부를 때는 `node scripts/run-vitest.mjs run`을 쓴다.

## 폴더 구조

```
src/
  api/            axios 인스턴스(http.js), 토큰 저장소(token.js), 탭 간 락(lock.js),
                  탭 간 로그아웃 알림(sessionSync.js), 채팅 연결(stomp.js),
                  에러 문구(errors.js), 기능별 API 함수(auth, users, regions, contents,
                  tourSpots, localPosts, courses, guideRecruits, payments, verification, chat, files, admin)
  assets/         logo.svg(헤더·푸터 로고). 브라우저 탭 아이콘은 public/favicon.svg
  stores/         auth.js(로그인 상태, 탭 간 로그아웃), admin.js(관리자 여부, 진행 중인 관리 작업, 수동 동기화), chatBadge.js(채팅 안 읽음 수)
  router/         라우트 표, 회원 전용 가드, 제목·스크롤 처리, viewLoad.js(화면 파일을 받지 못했을 때)
  components/
    auth/         SignedOutNotice(쓰던 중 로그아웃된 안내), useSignedOutDraft.js, CheckboxField, ProviderButton
    layout/       AppHeader, AppFooter, ViewLoadNotice(화면 파일 실패 안내와 다시 시도)
    common/       BaseButton, ChipGroup, EmptyState, ErrorNotice, LoadingBlock, PageHeader, ConfirmDialog
    contents/     ContentCard(목록 카드), SearchForm·RegionSelect(동네·키워드 검색), PaginationNav(쪽 이동),
                  exploreQuery.js(홈과 마실 코스의 목록 조건 ↔ URL 쿼리), regionCache.js(지역 목록 캐시)
    posts/        PostGallery·PostPhoto(글 사진), PostLikeButton, PostComments·CommentForm·CommentItem,
                  PostPhotoPicker(사진 고르기), postModel.js(글자 수·사진 제한, 요청 본문)
    guides/       GuideCard(목록 카드), GuideStatusTag, GuideCourse(연결 코스), GuideApplyPanel(참여 신청·문의),
                  GuideApplicants(신청자 승인·거절), guideModel.js(목록 조건, 입력 제한, 요청 본문)
    payments/     FeePayment(참가비 상태·결제 버튼), FeeTag, tossWindow.js(토스 결제창 열기),
                  paymentModel.js(참가비 상태 계산, 결제 결과 주소 읽기, 정산 합계)
    map/          MapView(공용 Leaflet 지도), geo.js(좌표 검사, [lng, lat] → [lat, lng] 변환)
    admin/        AdminSummary(요약 카드), AdminComments(글별 댓글), usePagedQuery.js(목록 ↔ URL 쿼리),
                  useHiddenList.js(숨긴 항목 목록), contentActions.js(숨김·복구·삭제)
  views/          화면(기능별 폴더)
  utils/          format.js(거리·시간·날짜), contentTypes.js(유형 8개), text.js(HTML 제거)
  styles/         tokens.css(디자인 토큰), base.css(리셋·타이포·공통 유틸)
```

### 기능별 소유 폴더

공통 파일(`api/`, `stores/`, `router/`, `components/`, `utils/`, `styles/`, 설정 파일)은 기반 작업에서 만들었다.
기능 작업은 자기 폴더의 화면을 채운다. 공통 파일을 바꿔야 하면 따로 알린다.

| 기능 | 폴더 | 화면 |
|---|---|---|
| contents | `src/views/contents/` | `/`, `/places/:spotId` |
| posts | `src/views/posts/` | `/posts/new`, `/posts/:postId`, `/posts/:postId/edit` |
| auth | `src/views/auth/` | `/login`, `/signup/agreements` |
| mypage | `src/views/mypage/` | `/me`, `/me/verification`, `/me/withdraw` |
| courses | `src/views/courses/` | `/courses`, `/courses/new`, `/courses/:courseId`, `/courses/:courseId/edit` |
| guides | `src/views/guides/` | `/guides`, `/guides/new`, `/guides/:recruitId`, `/guides/:recruitId/edit` |
| payments | `src/views/payments/` | `/guides/:recruitId/payment/success`, `/guides/:recruitId/payment/fail`, `/me/payments`, `/me/settlements` |
| chat | `src/views/chat/` | `/chat`, `/chat/:roomId` |
| admin | `src/views/admin/` | `/admin/users`, `/admin/contents`, `/admin/tour-sync` |

## API 사용 메모

- API 함수는 응답 래퍼 `{success, code, message, data}`를 풀어 `data`만 돌려준다. 실패는 `ApiError(status, code, message)`.
- 화면 문구는 `messageOf(error)`(`src/api/errors.js`)로 만든다.
- 401이면 refresh 후 1회 재시도한다. refresh는 탭을 포함해 한 번에 하나만 보낸다
  (동시에 보내면 백엔드가 토큰 재사용으로 보고 세션을 폐기한다). refresh를 직접 부르지 말고 `refreshAccessToken()`을 쓴다.
- Access 토큰은 메모리에만 둔다(`src/api/token.js`). refresh가 401로 실패할 때만 토큰을 비우고,
  네트워크 오류·타임아웃·5xx에서는 로그인 상태를 유지한다. refresh 요청의 타임아웃은 60초다.
- 한 탭에서 로그아웃하거나 탈퇴하면 `src/api/sessionSync.js`(BroadcastChannel)로 회원 ID만 알리고, 같은 회원인 다른 탭도 로그아웃 상태가 된다.
  다른 계정으로 로그인한 탭은 그대로 둔다. 세션 만료 때처럼 화면은 옮기지 않아 쓰던 내용이 남는다.
- 회원에게만 보이는 입력칸(댓글, 답글, 투어 신청)은 `useMemberForm()`(`src/components/auth/useSignedOutDraft.js`)으로 보인다.
  쓰던 글이 있는 채 로그아웃되면 글을 남기고 보내기를 막으며 `SignedOutNotice`를 보인다. 다른 탭에서 같은 계정으로 로그인한 뒤
  "로그인 다시 확인"을 누르면 이어서 보낼 수 있다. 글은 저장소에 넣지 않으므로 이 화면을 떠나려 하면 확인 창을 띄운다.
- 채팅 연결은 heartbeat를 양방향 10초로 켠다(백엔드와 같은 값). 서버 신호가 20초 넘게 없으면 끊긴 것으로 보고 다시 연결한다.
  브라우저가 오프라인을 알리거나 보낸 메시지가 5초 안에 돌아오지 않으면 heartbeat를 기다리지 않고 끊긴 것으로 본다.
- 채팅은 연결되고 방을 구독한 동안에만 보낼 수 있다. 막힌 동안에도 글은 쓸 수 있고, 다시 연결돼도 저절로 보내지 않는다.
  전달됐는지 모르는 글은 입력칸에 되돌리고(쓰던 글이 있으면 따로 보인다), 보내지 못한 파일은 "보내기" 버튼과 함께 남긴다.
  늦게라도 대화에 나타나면 지운다. 다시 연결되면 대화를 읽어 전달 여부를 확인할 때까지(최대 10초) 보내기를 막아 두 번 보내지 않게 한다. 이런 메시지가 남은 채 화면을 나가려 하면 확인 창을 띄운다.
- refresh로 받은 회원이 이 탭의 화면을 쓰던 회원과 다르면 토큰을 버리고 `ACCOUNT_CHANGED`로 끝낸다. 요청을 다시 보내지 않으므로
  화면에 남은 글이 다른 계정으로 저장되지 않는다. 새로고침하면 지금 로그인한 계정으로 시작한다.
- 로딩 영역은 `<LoadingBlock>`(role=status)으로 알리고, `aria-busy`는 내용이 채워질 영역에 직접 둔다.
- 파일 내려받기는 Bearer가 필요하므로 `<img src>`로 쓰지 말고 `downloadBlob()` → `URL.createObjectURL`(다 쓰면 해제).
- TourAPI `overview`·`homepage`에는 HTML이 섞여 있다. `v-html` 대신 `stripHtml()`, `extractFirstUrl()`을 쓴다.
- 지도는 Leaflet + OSM 타일(키 불필요). 경로 `routePolyline`은 `[lng, lat]`이므로 Leaflet에 넣을 때 뒤집는다.

## 화면 간 약속

- 라우트의 화면은 `lazyView(() => import(…))`로 등록한다(`src/router/viewLoad.js`). 화면 파일을 받지 못하면 `ViewLoadNotice`가 안내한다.
  스스로 새로고침하지 않는다. "다시 시도"를 누르면 그 자리에서 다시 받아 보고, 안 되면(새 배포로 옛 파일이 없어진 경우 등) 서버에 닿을 때만 그 주소를 새로 연다.
- 공용 지도 `src/components/map/MapView.vue`: `markers`(`[{lat, lng, label?, name?, title?, variant?: 'default'|'start'|'end'}]`),
  `polyline`(`[[lat, lng], ...]` Leaflet 순서), `height`, `fitPadding`, `label`(지도 영역 이름).
  `label`은 핀 안의 글자, `name`은 핀 옆에 늘 보이는 장소 이름이다. 이름이 겹치면 지도가 빈 쪽으로 옮기고, 자리가 없으면 숨긴다.
  백엔드 `routePolyline`(`[lng, lat]`)은 `src/components/map/geo.js`의 `toLatLngs()`로 바꿔 넘긴다.
- 장소 검색 패널 `src/components/courses/PlaceSearchPanel.vue`: 코스 편집 밖에서는 `targets`(`[{value, label}]`)로 넣을 곳을 정한다.
  하나만 주면 고르는 칩이 사라진다(노트 쓰기에서 사용).
- 현지인 노트와 투어의 새 사진은 저장을 누를 때 올린다. 미리 올리면 글쓰기를 그만둘 때 서버에 파일이 남는다.
  저장은 `src/components/posts/usePhotoSave.js`가 맡는다. 올리는 중에 나가면 남은 사진을 올리지 않고 글도 저장하지 않는다(고치던 글은 그대로 남는다).
  목록에서 한꺼번에 받으므로 긴 변이 1600px보다 크면 `shrinkPhoto()`로 줄여 올린다(움직이는 이미지와 투명한 곳이 있는 이미지는 원본). 사진의 위치 정보는 서버가 지운다.
- 투어 카드(`GuideCard.vue`)는 첫 사진만 받는다. 누르면 `GuidePhotoViewer.vue`가 카드를 채우고, "돌아가기"를 누르면 작은 사진 자리로 줄어든다. 나머지 사진은 넘길 때 받는다.
- 참가비 결제: 투어 상세(`FeePayment.vue`)가 주문을 만들어 토스 결제창을 열고, 토스가 `/guides/:recruitId/payment/success`나 `fail`로 돌려보낸다.
  `success`에 와도 아직 결제된 것이 아니다. 이 화면이 `POST /payments/confirm`을 불러야 결제된다. 같은 요청은 다시 보내도 한 번만 결제된다.
  결과를 모르는 오류(503, 시간 초과)에서는 새로 결제하게 하지 않고 같은 요청을 다시 보낸다.
- 코스의 이동 수단 `travelMode`는 `WALK`(도보)나 `CAR`(자동차)이고 코스마다 하나다. 새 코스는 도보가 기본이고, 유튜브 영상으로 바로 등록하면
  직접 고르지 않은 한 자동차로 계산한다. 시간을 보일 때는 `courseModel.js`의 `travelTimeText()`, `totalText()`로 이동 수단을 함께 적는다.
- 유튜브 영상으로 코스 만들기 `src/components/courses/VideoPlacePanel.vue`: 뽑은 장소를 버튼 한 번으로 저장한다(첫 장소 출발지, 마지막 장소 도착지).
  백엔드에 `GEMINI_API_KEY`와 `TMAP_APP_KEY`가 있어야 하고, 회원마다 하루 10번까지 쓸 수 있다.
- 남의 공개 코스는 "내 코스로 복사"(`src/components/courses/CourseCopy.vue`)로 내 코스에 저장한다. 버튼은 코스 상세와 노트 상세의 코스 부분에 있다.
  저장된 거리·시간·경로선을 그대로 보내 경로를 다시 계산하지 않고, 출발 시각은 다음 정시로 넣는다.
- 채팅 플로팅 버튼: 로그인한 회원에게 채팅 화면을 뺀 화면의 오른쪽 아래에 안 읽은 수와 함께 보인다.
- 1:1 대화방은 목록과 방 화면에서 상대 이름 아래에 문의한 모집의 제목(`recruitTitle`)을 보인다. `null`이면 이름만 보인다.
- 대화 요약 `src/components/chat/ChatSummaryDialog.vue`: 메시지가 외부 AI로 나가므로 안내를 먼저 보이고 "요약하기"를 눌러야 요청한다.
  회원마다 하루 10번까지 쓸 수 있고 창에 오늘 남은 횟수를 보인다. 이 요청의 타임아웃은 60초다. 결과는 브라우저에 저장하지 않아 닫으면 사라진다.
- 관광지 상세는 관광공사 사진, 소개글 원문, 이용 정보로 시작한다. 회원이 "AI로 한눈에 보기"를 누르면
  `useSpotGuide()`로 AI 소개를 받는 동안 원래 화면을 두고, 다 받으면 한 줄 소개, 추천도, 이용 정보, 즐길 거리, 근처 장소, 추천 대상을 위에서부터 펼친다. 실패하면 원문과 다시 시도 버튼을 보여 준다.
  한 번 펼친 장소는 `openedSpots.js`가 회원별로 localStorage에 기억해 다시 들어와도 펼친 채로 보인다. 이때는 애니메이션을 쓰지 않는다.
- 추천도(`SpotTaste.vue`)는 서버가 저장한 코스와 좋아요로 계산한 `taste`를 문장으로 바꿔 보인다(`tasteModel.js`). `taste`가 `null`이면 숨긴다.
- 관광지 사진(`SpotGallery.vue`)은 한 장씩 넘겨 보고 자르지 않는다. TourAPI가 주는 `_image2_`(폭 940px)를 먼저 보이고, 같은 이름의 원본 `_image1_`이 있고 더 크면 바꾼다(`SpotPhoto.vue`).
- 네이버 후기·검색 링크는 `src/utils/naver.js`가 장소 이름과 지역으로 만든다. API 키는 쓰지 않는다.
- 관광지 상세의 "이 장소로 코스 만들기"는 `/courses/new?spotId={spotId}`로 간다. 근처 장소를 함께 고르면 `spotId`를 여러 번 붙인다(고른 순서).
  코스 편집 화면은 이 쿼리를 받으면 `getTourSpot(spotId)` → `tourSpotToStop()`으로 경유지에 넣는다.
- 홈(`/`)은 관광공사 정보와 현지인 노트를 함께 보이고, 검색, 거르기, 정렬, 쪽 넘기기를 모두 이 화면에서 한다.
- 마실 코스(`/courses`)는 현지인 산책 노트 목록이고 비회원도 본다. 내 코스 목록은 마이페이지(`/me#courses`)에 있다.
- 홈과 마실 코스의 목록 조건은 `/`와 `/courses`의 URL 쿼리 `source`, `sidoCode`, `sigunguCode`, `contentTypeId`, `keyword`, `sort`, `page`로 주고받는다.
  기본값(`ALL`, `latest`, 1쪽 등)은 쿼리에서 뺀다. 마실 코스는 늘 현지인 노트만 보이므로 `source`를 넣지 않는다.

## 관리자 화면과 지금 API의 한계

- 내 정보와 토큰에 권한이 없어 `GET /admin/users?page=1&size=1`이 403인지로 관리자 여부를 판별한다(`src/stores/admin.js`).
  화면 제한은 편의이고 실제 권한은 서버가 검사한다. 관리자에게는 마이페이지에 들어가는 버튼이 보인다.
- 숨긴 항목은 `GET /admin/contents/{contentType}/hidden`으로 탭 종류별로 불러와 복구한다. 다른 관리자가 숨긴 항목도 보인다.
  순서는 ID 내림차순이고, 숨긴 시각과 숨긴 관리자는 응답에 없다. 이 목록의 쪽 번호는 URL에 두지 않는다.
- 숨김과 복구는 `PATCH /admin/contents/{contentType}/{id}/hide`에 바랄 상태 `{"hidden": true|false}`를 보낸다. 이미 그 상태여도 성공한다.
- 전체 댓글 목록 API가 없어 추천 글을 골라 그 글의 댓글을 관리한다.
