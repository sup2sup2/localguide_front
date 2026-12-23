<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { getMyApplications, getMyCourses, getMyPosts, getMyRecruits } from '@/api/users'
import { getMyVerification } from '@/api/verification'
import { useAdminStore } from '@/stores/admin'
import { useAuthStore } from '@/stores/auth'
import { formatDate } from '@/utils/format'
import SignedOutNotice from '@/components/auth/SignedOutNotice.vue'
import BaseButton from '@/components/common/BaseButton.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import ErrorNotice from '@/components/common/ErrorNotice.vue'
import LoadingBlock from '@/components/common/LoadingBlock.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import GuideStatusTag from '@/components/guides/GuideStatusTag.vue'
import { travelTimeText } from '@/components/courses/courseModel'
import { APPLICATION_STATUS, formatMeeting } from '@/components/guides/guideModel'
import NicknameEditor from '@/components/mypage/NicknameEditor.vue'
import VerificationStatus from '@/components/mypage/VerificationStatus.vue'
import { useShowMore } from '@/components/mypage/useShowMore'
import { useLoader } from '@/components/mypage/useLoader'
import FeeTag from '@/components/payments/FeeTag.vue'
import { feeStatus } from '@/components/payments/paymentModel'

const PROVIDER_LABELS = { KAKAO: '카카오', GOOGLE: 'Google' }

const router = useRouter()
const auth = useAuthStore()
const admin = useAdminStore()

const providerLabel = computed(() => {
  const p = auth.user?.provider
  return PROVIDER_LABELS[p] || p || ''
})

// 구역마다 따로 불러온다. 하나가 실패해도 나머지는 보인다.
const verification = useLoader(getMyVerification)
const courses = useLoader(getMyCourses)
const posts = useLoader(getMyPosts)
const applications = useLoader(getMyApplications)
const recruits = useLoader(getMyRecruits)

const courseList = computed(() => (Array.isArray(courses.data.value) ? courses.data.value : []))
const postList = computed(() => (Array.isArray(posts.data.value) ? posts.data.value : []))
const recruitList = computed(() => (Array.isArray(recruits.data.value) ? recruits.data.value : []))
const applicationList = computed(() =>
  (Array.isArray(applications.data.value) ? applications.data.value : []).map((a) => ({
    ...a,
    // 가이드가 투어를 취소하면 신청 상태는 그대로이므로 투어 상태를 대신 보여 준다
    label: a.recruitStatus === 'CANCELED' ? '취소된 투어' : APPLICATION_STATUS[a.status],
    fee: feeStatus({ ...a, status: a.recruitStatus }, a),
  })),
)

// 많으면 처음 몇 건만 보인다
const { shown: shownCourses, rest: restCourses, listEl: courseUl, showAll: showCourses } = useShowMore('courses', courseList)
const { shown: shownPosts, rest: restPosts, listEl: postUl, showAll: showPosts } = useShowMore('posts', postList)
const {
  shown: shownApplications,
  rest: restApplications,
  listEl: applicationUl,
  showAll: showApplications,
} = useShowMore('applications', applicationList)
const { shown: shownRecruits, rest: restRecruits, listEl: recruitUl, showAll: showRecruits } = useShowMore('recruits', recruitList)

function courseMeta(c) {
  const parts = []
  if (typeof c.stopCount === 'number') parts.push(c.stopCount > 0 ? `경유지 ${c.stopCount}곳` : '경유지 없음')
  const time = travelTimeText(c)
  if (time) parts.push(time)
  const made = formatDate(c.createdAt)
  if (made) parts.push(`${made}에 만듦`)
  return parts.join(', ')
}

const loggingOut = ref(false)
async function onLogout() {
  if (loggingOut.value) return
  loggingOut.value = true
  const done = auth.logout() // 첫 await 전에 로컬 상태를 비운다
  router.replace('/')
  await done
}

// 화면에 있는 동안 로그인이 풀리면(세션 만료, 다른 탭의 로그아웃) 내용 대신 로그인 안내를 보인다.
// 직접 로그아웃했을 때는 곧 홈으로 가므로 보이지 않는다.
const signedOut = computed(() => !auth.isLoggedIn && !auth.signedOutHere)

function loadAll() {
  verification.load()
  courses.load()
  posts.load()
  applications.load()
  recruits.load()
  admin.check() // 관리자일 때만 링크를 보인다. 확인에 실패하면 링크만 숨는다
}

onMounted(() => {
  // 가입 직후 내 정보를 못 읽었으면 다시 읽는다
  if (auth.isLoggedIn && !auth.user?.nickname) auth.refreshMe().catch(() => {})
  loadAll()
})
// "로그인 다시 확인"으로 이 화면에서 다시 로그인된 경우
watch(
  () => auth.isLoggedIn,
  (on) => {
    if (on) loadAll()
  },
)
</script>

<template>
  <div class="mypage">
    <div class="mypage__band">
      <div class="container mypage__band-inner">
        <PageHeader title="마이페이지">
          <template v-if="admin.isAdmin" #actions>
            <BaseButton to="/admin" variant="secondary">관리자 화면</BaseButton>
          </template>
        </PageHeader>

        <SignedOutNotice
          v-if="signedOut"
          class="mypage__signed-out"
          view-only
          message="로그아웃돼 마이페이지를 볼 수 없어요. 다른 탭에서 같은 계정으로 로그인했다면 다시 확인해 주세요."
        />
        <div v-else class="mypage__cards">
          <section class="card" aria-labelledby="profile-title">
            <h2 id="profile-title" class="card__title">내 정보</h2>
            <dl class="profile">
              <div class="profile__row">
                <dt>닉네임</dt>
                <dd><NicknameEditor /></dd>
              </div>
              <div class="profile__row">
                <dt>로그인 방식</dt>
                <dd>{{ providerLabel ? `${providerLabel} 계정` : '확인하지 못했어요' }}</dd>
              </div>
            </dl>
          </section>

          <section
            class="card"
            aria-labelledby="verify-title"
            :aria-busy="verification.loading.value ? 'true' : undefined"
          >
            <h2 id="verify-title" class="card__title">현지인 인증</h2>
            <ErrorNotice
              v-if="verification.error.value"
              :error="verification.error.value"
              retry
              :retrying="verification.loading.value"
              @retry="verification.load"
            />
            <LoadingBlock v-else-if="verification.loading.value" :lines="2" label="인증 상태를 불러오는 중" />
            <VerificationStatus v-else :verification="verification.data.value" />
          </section>
        </div>
      </div>
    </div>

    <div v-if="!signedOut" class="container mypage__body">
      <!-- id는 MY_COURSES_PATH(/me#courses)가 가리킨다 -->
      <section
        id="courses"
        class="block"
        aria-labelledby="courses-title"
        :aria-busy="courses.loading.value ? 'true' : undefined"
      >
        <div class="block__head">
          <h2 id="courses-title" class="block__title">내 마실 코스</h2>
          <RouterLink to="/courses/new" class="block__link">코스 만들기</RouterLink>
        </div>
        <ErrorNotice
          v-if="courses.error.value"
          :error="courses.error.value"
          retry
          :retrying="courses.loading.value"
          @retry="courses.load"
        />
        <LoadingBlock v-else-if="courses.loading.value" :lines="3" label="내 코스를 불러오는 중" />
        <EmptyState
          v-else-if="!courseList.length"
          message="아직 만든 마실 코스가 없어요."
          description="가 보고 싶은 곳을 이어 첫 코스를 만들어 보세요."
          action-label="코스 만들기"
          action-to="/courses/new"
        />
        <template v-else>
          <ul ref="courseUl" class="courses">
            <li v-for="c in shownCourses" :key="c.courseId">
              <RouterLink :to="`/courses/${encodeURIComponent(c.courseId)}`" class="course">
                <strong class="course__title">{{ c.title }}</strong>
                <span class="course__route">
                  {{ c.departureName }}<span class="sr-only">에서</span>{{ ' ' }}<span aria-hidden="true">→</span>
                  {{ c.arrivalName }}<span class="sr-only">까지</span>
                </span>
                <span v-if="courseMeta(c)" class="course__meta">{{ courseMeta(c) }}</span>
              </RouterLink>
            </li>
          </ul>
          <BaseButton
            v-if="restCourses"
            class="block__more"
            variant="secondary"
            pill
            :aria-label="`내 마실 코스 ${restCourses}개 더 보기`"
            @click="showCourses"
          >
            {{ restCourses }}개 더 보기
          </BaseButton>
        </template>
      </section>

      <section class="block" aria-labelledby="posts-title" :aria-busy="posts.loading.value ? 'true' : undefined">
        <div class="block__head">
          <h2 id="posts-title" class="block__title">내가 쓴 글</h2>
          <RouterLink to="/posts/new" class="block__link">노트 쓰기</RouterLink>
        </div>
        <ErrorNotice
          v-if="posts.error.value"
          :error="posts.error.value"
          retry
          :retrying="posts.loading.value"
          @retry="posts.load"
        />
        <LoadingBlock v-else-if="posts.loading.value" :lines="3" label="내가 쓴 글을 불러오는 중" />
        <p v-else-if="!postList.length" class="block__empty">아직 쓴 글이 없어요.</p>
        <template v-else>
          <ul ref="postUl" class="posts">
            <li v-for="p in shownPosts" :key="p.postId" class="post">
              <RouterLink :to="`/posts/${encodeURIComponent(p.postId)}`" class="post__title">{{ p.title }}</RouterLink>
              <span class="post__meta">
                <span>{{ formatDate(p.createdAt) }}에 씀</span>
                <span v-if="p.hidden" class="post__chip">숨김 처리됨</span>
              </span>
            </li>
          </ul>
          <BaseButton
            v-if="restPosts"
            class="block__more"
            variant="secondary"
            pill
            :aria-label="`내가 쓴 글 ${restPosts}개 더 보기`"
            @click="showPosts"
          >
            {{ restPosts }}개 더 보기
          </BaseButton>
        </template>
      </section>

      <section
        class="block"
        aria-labelledby="applications-title"
        :aria-busy="applications.loading.value ? 'true' : undefined"
      >
        <div class="block__head">
          <h2 id="applications-title" class="block__title">신청한 투어</h2>
          <RouterLink to="/me/payments" class="block__link">결제 내역</RouterLink>
        </div>
        <ErrorNotice
          v-if="applications.error.value"
          :error="applications.error.value"
          retry
          :retrying="applications.loading.value"
          @retry="applications.load"
        />
        <LoadingBlock v-else-if="applications.loading.value" :lines="3" label="신청한 투어를 불러오는 중" />
        <p v-else-if="!applicationList.length" class="block__empty">
          아직 신청한 투어가 없어요. <RouterLink to="/guides" class="block__link">동네 투어 보기</RouterLink>
        </p>
        <template v-else>
          <ul ref="applicationUl" class="posts">
            <li v-for="a in shownApplications" :key="a.applicationId" class="post">
              <RouterLink :to="`/guides/${encodeURIComponent(a.recruitId)}`" class="post__title">{{ a.title }}</RouterLink>
              <span class="post__meta">
                <span>{{ formatMeeting(a.meetingAt) }}</span>
                <span class="post__chip">{{ a.label }}</span>
                <FeeTag v-if="a.fee" :status="a.fee" />
                <BaseButton
                  v-if="a.fee === 'UNPAID'"
                  size="sm"
                  :to="`/guides/${encodeURIComponent(a.recruitId)}`"
                  :aria-label="`${a.title} 참가비 결제하러 가기`"
                >
                  결제하러 가기
                </BaseButton>
              </span>
            </li>
          </ul>
          <BaseButton
            v-if="restApplications"
            class="block__more"
            variant="secondary"
            pill
            :aria-label="`신청한 투어 ${restApplications}개 더 보기`"
            @click="showApplications"
          >
            {{ restApplications }}개 더 보기
          </BaseButton>
        </template>
      </section>

      <section class="block" aria-labelledby="recruits-title" :aria-busy="recruits.loading.value ? 'true' : undefined">
        <div class="block__head">
          <h2 id="recruits-title" class="block__title">내가 연 투어</h2>
          <span class="block__links">
            <RouterLink to="/me/settlements" class="block__link">정산 내역</RouterLink>
            <RouterLink to="/guides/new" class="block__link">투어 열기</RouterLink>
          </span>
        </div>
        <ErrorNotice
          v-if="recruits.error.value"
          :error="recruits.error.value"
          retry
          :retrying="recruits.loading.value"
          @retry="recruits.load"
        />
        <LoadingBlock v-else-if="recruits.loading.value" :lines="3" label="내가 연 투어를 불러오는 중" />
        <p v-else-if="!recruitList.length" class="block__empty">아직 연 투어가 없어요.</p>
        <template v-else>
          <ul ref="recruitUl" class="posts">
            <li v-for="r in shownRecruits" :key="r.recruitId" class="post">
              <RouterLink :to="`/guides/${encodeURIComponent(r.recruitId)}`" class="post__title">{{ r.title }}</RouterLink>
              <span class="post__meta">
                <span>{{ formatMeeting(r.meetingAt) }}</span>
                <span>{{ r.maxParticipants }}명 중 {{ r.approvedCount }}명 확정</span>
                <GuideStatusTag :status="r.status" />
                <span v-if="r.hidden" class="post__chip">숨김 처리됨</span>
              </span>
            </li>
          </ul>
          <BaseButton
            v-if="restRecruits"
            class="block__more"
            variant="secondary"
            pill
            :aria-label="`내가 연 투어 ${restRecruits}개 더 보기`"
            @click="showRecruits"
          >
            {{ restRecruits }}개 더 보기
          </BaseButton>
        </template>
      </section>

      <div class="mypage__footer">
        <BaseButton variant="secondary" :loading="loggingOut" @click="onLogout">로그아웃</BaseButton>
        <RouterLink to="/me/withdraw" class="mypage__withdraw">회원 탈퇴</RouterLink>
      </div>
    </div>
  </div>
</template>

<style scoped>
.mypage__band {
  background: var(--c-sage);
}

.mypage__band-inner {
  padding-block: 48px 52px;
}

.mypage__signed-out {
  margin-top: 24px;
}

.mypage__cards {
  margin-top: 24px;
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 380px), 1fr));
  gap: 20px;
}

.card {
  min-width: 0;
  padding: 24px;
  border-radius: var(--r-xl);
  background: var(--c-white);
}

.card__title {
  font-size: 21px;
  margin-bottom: 14px;
}

.profile {
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.profile__row {
  display: grid;
  grid-template-columns: 88px 1fr;
  gap: 12px;
  align-items: baseline;
}

.profile__row dt {
  font-size: var(--fs-sub);
  color: var(--c-muted);
}

.profile__row dd {
  margin: 0;
  min-width: 0;
}

.mypage__body {
  padding-block: 48px 72px;
}

.block + .block {
  margin-top: 56px;
}

.block__head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: baseline;
  gap: 8px 12px;
}

.block__more {
  margin-top: 16px;
}

.block__title {
  font-size: clamp(22px, 3vw, 28px);
}

.block__link {
  display: inline-flex;
  align-items: center;
  min-height: var(--tap);
  font-weight: 500;
}

.block__links {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 0 18px;
}

.block__empty {
  padding: 24px 0;
  color: var(--c-muted);
}

.courses {
  margin: 18px 0 0;
  padding: 0;
  list-style: none;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 300px), 1fr));
  gap: 16px;
}

.course {
  display: flex;
  flex-direction: column;
  gap: 6px;
  height: 100%;
  padding: 20px;
  border: 1px solid var(--c-line);
  border-radius: var(--r-lg);
  color: var(--c-ink);
  text-decoration: none;
  transition: border-color var(--t-fast), background-color var(--t-fast);
}
.course:hover {
  border-color: var(--c-pine);
  background: var(--c-sage);
  color: var(--c-ink);
}

.course__title {
  font-family: var(--font-title);
  font-size: 19px;
  line-height: 1.4;
}

.course__route {
  font-weight: 500;
}

.course__meta {
  font-size: var(--fs-sub);
  color: var(--c-muted);
}

.posts {
  margin: 14px 0 0;
  padding: 0;
  list-style: none;
}

.post {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 4px 16px;
  padding: 14px 0;
  border-bottom: 1px solid var(--c-line);
}

.post__title {
  min-width: 0;
  padding-block: 10px;
  margin-block: -10px; /* 줄 높이는 그대로 두고 누르는 자리만 넓힌다 */
  font-weight: 500;
}

.post__meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  font-size: var(--fs-sub);
  color: var(--c-muted);
}

.post__chip {
  padding: 1px 8px;
  border-radius: 6px;
  background: var(--c-chip);
  color: var(--c-ink);
  font-size: var(--fs-small);
  font-weight: 700;
}

.mypage__footer {
  margin-top: 64px;
  padding-top: 24px;
  border-top: 1px solid var(--c-line);
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.mypage__withdraw {
  display: inline-flex;
  align-items: center;
  min-height: var(--tap);
  padding: 0 4px;
  font-size: var(--fs-sub);
  color: var(--c-muted);
}
.mypage__withdraw:hover {
  color: var(--c-ink);
}

@media (max-width: 640px) {
  .mypage__band-inner {
    padding-block: 28px 32px;
  }
  .card {
    padding: 20px;
  }
  .profile__row {
    grid-template-columns: 1fr;
    gap: 4px;
  }
  .mypage__body {
    padding-block: 32px 48px;
  }
}
</style>
