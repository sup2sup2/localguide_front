<script setup>
// 코스 만들기(/courses/new)와 고치기(/courses/:courseId/edit). 회원 전용.
// - 출발지·도착지·경유지는 장소 검색 패널에서 고른다. /courses/new?spotId= 로 오면 그 관광지를 경유지로 미리 넣는다(여러 개 가능).
// - 출발지와 도착지가 정해지면 경로를 계산한다(마지막 입력의 결과만 반영, useRoutePlanner).
// - 저장은 지금 입력과 맞는 경로 결과가 있을 때만 한다. 거리·시간·경로는 그 결과를 그대로 보낸다.
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import { onBeforeRouteLeave, onBeforeRouteUpdate, useRoute } from 'vue-router'
import { createCourse, getCourse, optimizeCourse, updateCourse } from '@/api/courses'
import { messageOf } from '@/api/errors'
import { isCanceled } from '@/api/http'
import { getMyCourses } from '@/api/users'
import { getTourSpot, tourSpotToStop } from '@/api/tourSpots'
import { parseLocalDateTime } from '@/utils/format'
import BaseButton from '@/components/common/BaseButton.vue'
import ChipGroup from '@/components/common/ChipGroup.vue'
import ErrorNotice from '@/components/common/ErrorNotice.vue'
import LoadingBlock from '@/components/common/LoadingBlock.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import { useBackToDetail } from '@/components/contents/backToList'
import CourseStopList from '@/components/courses/CourseStopList.vue'
import PlaceSearchPanel from '@/components/courses/PlaceSearchPanel.vue'
import VideoPlacePanel from '@/components/courses/VideoPlacePanel.vue'
import { useRoutePlanner } from '@/components/courses/useRoutePlanner'
import {
  MAX_STOPS,
  MY_COURSES_PATH,
  TITLE_MAX,
  TRAVEL_MODES,
  applyStopOrder,
  buildCourseRequest,
  buildMarkers,
  buildRouteRequest,
  courseRoute,
  hasCoords,
  isRouteConsistent,
  isSavedCourse,
  moveItem,
  nextHour,
  parseInputValue,
  pointProblem,
  routeKey,
  samePlace,
  sortedStops,
  stopProblem,
  textLength,
  toInputValue,
  toPoint,
  toStop,
  totalText,
  validateCourse,
  withObject,
  withTopic,
} from '@/components/courses/courseModel'
import MapView from '@/components/map/MapView.vue'
import { toLatLngs } from '@/components/map/geo'
import SaveFeedback from '@/components/posts/SaveFeedback.vue'
import { usePhotoSave } from '@/components/posts/usePhotoSave'

const props = defineProps({
  courseId: { type: String, default: null },
})

const route = useRoute()
const { toDetail, toDetailLink, isMoving } = useBackToDetail()
const uid = useId()
const ids = {
  title: `course-title-${uid}`,
  titleHint: `course-title-hint-${uid}`,
  titleError: `course-title-error-${uid}`,
  time: `course-time-${uid}`,
  timeError: `course-time-error-${uid}`,
  departureError: `course-departure-error-${uid}`,
  arrivalError: `course-arrival-error-${uid}`,
  stopsError: `course-stops-error-${uid}`,
  saveHint: `course-save-hint-${uid}`,
  optimizeHint: `course-optimize-hint-${uid}`,
  modeHint: `course-mode-hint-${uid}`,
}

const isEdit = computed(() => !!props.courseId)
const detailPath = computed(() => (props.courseId ? `/courses/${encodeURIComponent(props.courseId)}` : MY_COURSES_PATH))

// ---- 입력 ----
// 이름 칸은 v-model 대신 :value와 @input으로 잇는다. v-model은 한글을 조합하는 동안 글자 수를 늦게 센다.
const title = ref('')
const timeInput = ref('')
const travelMode = ref('WALK')
/** 이동 수단을 직접 골랐는지. 고르지 않았으면 영상으로 등록할 때 자동차로 바꾼다 */
const modeChosen = ref(false)
const departure = ref(null)
const arrival = ref(null)
const stops = ref([])
const target = ref('departure')

/** loading | ready | blocked(볼 수 없는 코스) | error */
const phase = ref('loading')
const loadError = ref(null)
const spotNotice = ref(null) // { text, error? }

const departureTime = computed(() => parseInputValue(timeInput.value))
const inputs = () => ({
  departure: departure.value,
  arrival: arrival.value,
  departureTime: departureTime.value,
  travelMode: travelMode.value,
  stops: stops.value,
})
const currentKey = computed(() => routeKey(inputs()))

// ---- 경로 ----
const planner = useRoutePlanner()
/** 고치는 코스에 저장된 경로와 그 입력(routeKey). 입력을 되돌리면 다시 계산하지 않고 이 경로를 쓴다 */
let savedRoute = null
const routeFresh = computed(
  () => planner.isFreshFor(currentKey.value) && isRouteConsistent(planner.result.value, stops.value.length),
)
const freshRoute = computed(() => (routeFresh.value ? planner.result.value : null))

watch(currentKey, (key) => {
  if (phase.value !== 'ready') return
  if (key == null) {
    planner.reset()
    return
  }
  if (planner.key.value === key && ['ok', 'loading'].includes(planner.status.value)) return
  if (savedRoute?.key === key) {
    planner.set(savedRoute.route, key)
    return
  }
  planner.schedule(buildRouteRequest(inputs()), key)
})

function recalc() {
  const key = currentKey.value
  if (!key) return
  planner.schedule(buildRouteRequest(inputs()), key, { immediate: true })
}

const markers = computed(() => buildMarkers(inputs()))
const polyline = computed(() => {
  const line = freshRoute.value?.routePolyline
  return Array.isArray(line) && line.length ? toLatLngs(line) : []
})

// ---- 알림(role=status) ----
const announcement = ref('')
function say(message) {
  announcement.value = ''
  nextTick(() => {
    announcement.value = message
  })
}

// ---- 경유지 조작과 포커스 ----
const controls = new Map()
function setControl(key, kind, comp) {
  const k = `${key}:${kind}`
  if (comp) controls.set(k, comp)
  else controls.delete(k)
}
function focusComp(comp) {
  const el = comp?.$el ?? comp
  if (el && typeof el.focus === 'function' && !el.disabled) {
    el.focus()
    return true
  }
  return false
}
function focusControl(key, kind) {
  const order = { up: ['up', 'down', 'remove'], down: ['down', 'up', 'remove'], remove: ['remove'] }[kind] || [kind]
  for (const k of order) if (focusComp(controls.get(`${key}:${k}`))) return true
  return false
}

const stopsHeading = ref(null)
const searchPanel = ref(null)
const titleInput = ref(null)
const timeField = ref(null)

async function move(index, delta) {
  const to = index + delta
  if (to < 0 || to >= stops.value.length) return
  const item = stops.value[index]
  stops.value = moveItem(stops.value, index, to)
  say(`${withObject(item.placeName)} ${to + 1}번째로 옮겼어요.`)
  await nextTick()
  focusControl(item.uid, delta < 0 ? 'up' : 'down')
}

async function remove(index) {
  const item = stops.value[index]
  if (!item) return
  stops.value = stops.value.filter((_, i) => i !== index)
  pickError.value = ''
  pickFeedback.value = null
  say(`${withObject(item.placeName)} 경유지에서 뺐어요.`)
  await nextTick()
  const next = stops.value[index] || stops.value[index - 1]
  if (!next || !focusControl(next.uid, 'remove')) stopsHeading.value?.focus()
}

function choose(kind) {
  target.value = kind
  searchPanel.value?.focus()
}

/** 고른 장소를 넣지 못한 이유(role=alert). 다음에 제대로 넣으면 지운다. */
const pickError = ref('')
/** 누른 검색 결과 줄에 보일 안내 { text, error }. 읽어 주는 일은 pickError와 announcement가 맡는다 */
const pickFeedback = ref(null)

function onPick(place, where) {
  const done = putPlace(place, where)
  pickFeedback.value = { text: done || pickError.value, error: !done }
}

/** 장소를 넣는다. @returns {string} 넣었다는 문구. 넣지 못했으면 이유를 pickError에 두고 빈 문자열을 돌려준다 */
function putPlace(place, where) {
  if (where === 'departure' || where === 'arrival') {
    const point = toPoint(place)
    const problem = pointProblem(point, where === 'departure' ? '출발지' : '도착지')
    if (problem) {
      pickError.value = problem
      return ''
    }
    pickError.value = ''
    if (where === 'departure') departure.value = point
    else arrival.value = point
    const done = `${where === 'departure' ? '출발지' : '도착지'}로 정했어요.`
    say(`${withObject(point.name)} ${done}`)
    // 다음에 고를 곳으로 넘긴다
    if (!departure.value) target.value = 'departure'
    else if (!arrival.value) target.value = 'arrival'
    else target.value = 'stop'
    return done
  }
  if (stops.value.length >= MAX_STOPS) {
    pickError.value = `경유지는 ${MAX_STOPS}곳까지 넣을 수 있어요.`
    return ''
  }
  const stop = toStop(place)
  const problem = stopProblem(stop)
  if (problem) {
    pickError.value = problem
    return ''
  }
  if (stops.value.some((s) => samePlace(s, stop))) {
    pickError.value = `${withTopic(stop.placeName)} 이미 경유지에 있어요.`
    return ''
  }
  pickError.value = ''
  stops.value = [...stops.value, stop]
  say(`${withObject(place.placeName)} ${stops.value.length}번째 경유지로 넣었어요.`)
  return '경유지로 넣었어요.'
}

/** 영상에서 찾은 장소를 넣는다. 한 번에 넣어 경로도 한 번만 계산하고, 자리가 모자라면 앞에서부터 넣는다. */
function addFromVideo(places) {
  pickFeedback.value = null
  const added = []
  for (const place of places) {
    const stop = toStop(place)
    if (stops.value.length + added.length >= MAX_STOPS) break
    if (!stopProblem(stop) && ![...stops.value, ...added].some((s) => samePlace(s, stop))) added.push(stop)
  }
  if (!added.length) {
    pickError.value = '경유지로 넣을 수 있는 장소가 없어요. 이미 넣었거나 자리가 없는지 확인해 주세요.'
    return
  }
  pickError.value = ''
  stops.value = [...stops.value, ...added]
  if (added.length === 1) say(`${withObject(added[0].placeName)} ${stops.value.length}번째 경유지로 넣었어요.`)
  else if (added.length < places.length) say(`경유지는 ${MAX_STOPS}곳까지라 앞의 ${added.length}곳만 넣었어요.`)
  else say(`${added.length}곳을 경유지로 넣었어요.`)
}

function searchByName(name) {
  target.value = 'stop'
  searchPanel.value?.searchFor(name)
}

// ---- 순서 최적화 ----
const optimizing = ref(false)
const optimizeError = ref(null)
let optimizeSeq = 0
let optimizeController = null
const canOptimize = computed(() => stops.value.length >= 2 && currentKey.value != null)

async function optimize() {
  const key = currentKey.value
  if (!canOptimize.value || optimizing.value) return
  const before = stops.value
  const id = ++optimizeSeq
  optimizeController?.abort()
  const ctrl = new AbortController()
  optimizeController = ctrl
  optimizing.value = true
  optimizeError.value = null
  try {
    const res = await optimizeCourse(buildRouteRequest(inputs()), { signal: ctrl.signal })
    if (id !== optimizeSeq) return
    if (currentKey.value !== key || stops.value !== before) {
      say('추천을 받는 동안 코스가 바뀌어 추천 순서를 적용하지 않았어요.')
      return
    }
    const reordered = applyStopOrder(before, res?.stopOrder)
    const changed = reordered.some((s, i) => s !== before[i])
    stops.value = reordered
    const newKey = routeKey(inputs())
    if (isRouteConsistent(res?.route, reordered.length)) planner.set(res.route, newKey)
    else planner.schedule(buildRouteRequest(inputs()), newKey, { immediate: true })
    say(changed ? '추천 순서로 경유지를 바꿨어요.' : '지금 순서가 이미 추천 순서와 같아요.')
  } catch (e) {
    if (id !== optimizeSeq || isCanceled(e)) return
    optimizeError.value = e
  } finally {
    if (id === optimizeSeq) {
      optimizing.value = false
      optimizeController = null
    }
  }
}

// ---- 검증과 저장 ----
const submitted = ref(false)
const {
  saving,
  error: saveError,
  message: saveMessage,
  question: saveQuestion,
  save: runSave,
  stop: stopSave,
  confirmLeave,
} = usePhotoSave()
const saveButton = ref(null)
/** 응답을 받지 못한 새 코스를 내 코스에서 찾는 방법 */
const savedKind = {
  list: getMyCourses,
  detail: getCourse,
  idOf: (c) => c.courseId,
  similar: (row, body) => row.title === body.title && row.stopCount === body.stops.length,
  matches: isSavedCourse,
}
const saveBlocked = ref('')
const saved = ref(false)
/** 새 코스를 등록했는데 상세로 옮기지 못했을 때, 다시 눌러 또 등록하지 않게 한다 */
let createdPath = ''
/** 마지막으로 저장한 내용(currentState). 저장하고 상세로 옮기지 못했을 때, 바뀐 것이 없으면 또 저장하지 않는다 */
let savedState = null

const errors = computed(() => (submitted.value ? validateCourse({ title: title.value, ...inputs() }) : {}))
const titleLength = computed(() => textLength(title.value.trim()))

/** 출발지와 도착지는 골랐는데 출발 시각만 비어 경로를 계산하지 못하는지 */
const needsTime = computed(() => !departureTime.value && hasCoords(departure.value) && hasCoords(arrival.value))

/** 경로 결과가 지금 입력과 맞지 않아 저장할 수 없는 이유. 저장할 수 있으면 빈 문자열. */
const routeBlockReason = computed(() => {
  if (needsTime.value) return '출발 시각을 입력하면 경로를 계산한 뒤 저장할 수 있어요.'
  if (currentKey.value == null) return '출발지와 도착지를 고르면 경로를 계산한 뒤 저장할 수 있어요.'
  // 추천 순서가 오면 경유지 순서와 경로가 바뀌므로, 지금 경로가 맞더라도 기다린다.
  if (optimizing.value) return '순서 추천을 받는 중이에요. 끝나면 저장할 수 있어요.'
  if (routeFresh.value) return ''
  if (planner.status.value === 'loading') return '경로를 계산하고 있어요. 계산이 끝나면 저장할 수 있어요.'
  if (planner.status.value === 'error') return '경로를 계산하지 못해 저장할 수 없어요. 경로를 다시 계산해 주세요.'
  return '경로가 지금 코스와 맞지 않아요. 경로를 다시 계산해 주세요.'
})

watch(routeBlockReason, (reason) => {
  if (!reason) saveBlocked.value = ''
})

/** 저장을 막고 있는데 진행 중인 계산도 없으면 "경로 다시 계산" 버튼을 보인다. */
const showRecalc = computed(
  () =>
    currentKey.value != null &&
    !optimizing.value &&
    !routeFresh.value &&
    !['loading', 'error'].includes(planner.status.value),
)

async function focusFirstError(errs) {
  await nextTick()
  if (errs.title) titleInput.value?.focus()
  else if (errs.departureTime) timeField.value?.focus()
  else if (errs.departure) focusComp(controls.get('departure:choose'))
  else if (errs.arrival) focusComp(controls.get('arrival:choose'))
  else if (errs.stops) stopsHeading.value?.focus()
}

async function save() {
  if (saving.value || isMoving()) return
  if (createdPath || savedState === currentState.value) {
    toDetail(createdPath || detailPath.value)
    return
  }
  submitted.value = true
  saveError.value = null
  saveBlocked.value = ''
  const errs = validateCourse({ title: title.value, ...inputs() })
  if (Object.keys(errs).length) {
    focusFirstError(errs)
    return
  }
  if (routeBlockReason.value) {
    saveBlocked.value = routeBlockReason.value
    return
  }
  const body = buildCourseRequest({ title: title.value, ...inputs(), route: freshRoute.value })
  const { courseId } = props
  const sent = currentState.value
  await runSave({
    ...(courseId
      ? { send: () => updateCourse(courseId, body) }
      : { create: { body: () => body, post: createCourse, put: updateCourse, kind: savedKind } }),
    done: (res, leaving) => {
      const path = `/courses/${encodeURIComponent(courseId || res.courseId)}`
      saved.value = true
      if (courseId) savedState = sent
      else createdPath = path
      if (!leaving) toDetail(path)
    },
  })
}

// ---- 영상에서 뽑은 장소로 바로 등록 ----
/** 영상 장소로 채운 입력(routeKey). 이 입력의 경로가 계산되면 저장한다. 등록 중이 아니면 null */
const registerKey = ref(null)
const registerError = ref(null)
// 다시 로그인하면 저장 오류와 함께 치운다
watch(saveError, (e) => {
  if (!e) registerError.value = null
})
const registering = computed(() => registerKey.value != null)

/** 첫 장소는 출발지, 마지막 장소는 도착지, 나머지는 경유지로 채우고 경로를 계산해 저장한다. */
function registerFromVideo({ title: videoTitle, places }) {
  if (registering.value || saving.value || places.length < 2) return
  const filled = departure.value || arrival.value || stops.value.length
  if (filled && !window.confirm('지금 고른 출발지, 도착지, 경유지를 영상에 나온 장소로 바꿔서 등록할까요?')) return
  optimizeSeq += 1
  optimizeController?.abort()
  optimizing.value = false
  registerError.value = null
  pickError.value = ''
  pickFeedback.value = null
  if (!title.value.trim()) title.value = [...(videoTitle || '유튜브 영상 코스')].slice(0, TITLE_MAX).join('')
  departure.value = toPoint(places[0])
  arrival.value = toPoint(places[places.length - 1])
  stops.value = places.slice(1, -1).map(toStop)
  // 영상에 나온 곳은 서로 멀 때가 많다.
  if (!modeChosen.value) travelMode.value = 'CAR'
  target.value = 'stop'
  const errs = validateCourse({ title: title.value, ...inputs() })
  if (Object.keys(errs).length) {
    submitted.value = true
    focusFirstError(errs)
    return
  }
  registerKey.value = currentKey.value
  if (!routeFresh.value) planner.schedule(buildRouteRequest(inputs()), currentKey.value, { immediate: true })
}

watch([registerKey, currentKey, routeFresh, planner.status], async () => {
  const key = registerKey.value
  if (key == null || saving.value) return
  if (currentKey.value !== key) {
    registerKey.value = null
    say('등록하는 동안 코스가 바뀌어 저장하지 않았어요.')
  } else if (routeFresh.value) {
    await save()
    registerError.value = saveError.value
    registerKey.value = null
  } else if (['ok', 'error'].includes(planner.status.value)) {
    registerError.value = planner.error.value || 'UNKNOWN'
    registerKey.value = null
  }
})

// ---- 저장하지 않은 변경 ----
const snapshot = ref('')
const currentState = computed(() =>
  JSON.stringify({
    title: title.value,
    time: timeInput.value,
    travelMode: travelMode.value,
    departure: departure.value,
    arrival: arrival.value,
    stops: stops.value.map(({ uid: _uid, ...rest }) => rest),
  }),
)
const dirty = computed(() => phase.value === 'ready' && !saved.value && currentState.value !== snapshot.value)

/** 나가기로 했는지. 다음 화면을 받는 동안 늦게 온 응답이 상세로 데려가지 않게 한다 */
let left = false

/** 나가기로 했으면 영상으로 등록하던 것도 멈춘다. 다음 화면을 받는 동안 경로가 와도 저장하지 않는다. */
function leave() {
  if (!confirmLeave(dirty.value)) return false
  registerKey.value = null
  return true
}

onBeforeRouteLeave(() => {
  left = leave()
  return left
})
onBeforeRouteUpdate((to, from) => to.path === from.path || leave())

function onBeforeUnload(e) {
  if (!dirty.value) return
  e.preventDefault()
  e.returnValue = ''
}
onMounted(() => window.addEventListener('beforeunload', onBeforeUnload))
onBeforeUnmount(() => {
  window.removeEventListener('beforeunload', onBeforeUnload)
  optimizeSeq += 1
  optimizeController?.abort()
})

// ---- 불러오기 ----
let initSeq = 0
onBeforeUnmount(() => {
  initSeq += 1 // 나간 뒤에 온 응답은 버린다
})

function resetForm() {
  stopSave() // 앞 코스의 저장이 이 코스에 섞이지 않게 한다
  createdPath = ''
  savedState = null
  savedRoute = null
  planner.reset()
  optimizeSeq += 1
  optimizeController?.abort()
  optimizing.value = false
  optimizeError.value = null
  pickError.value = ''
  pickFeedback.value = null
  title.value = ''
  timeInput.value = toInputValue(nextHour())
  travelMode.value = 'WALK'
  modeChosen.value = false
  departure.value = null
  arrival.value = null
  stops.value = []
  target.value = 'departure'
  spotNotice.value = null
  loadError.value = null
  submitted.value = false
  saveBlocked.value = ''
  saved.value = false
  registerKey.value = null
  registerError.value = null
}

function markReady() {
  phase.value = 'ready'
  snapshot.value = currentState.value
}

/** 관광지 상세에서 고른 곳을 고른 순서대로 경유지에 넣는다. 넣지 못한 곳은 이유를 알린다. */
async function prefillSpots(allIds, id) {
  const spotIds = allIds.slice(0, MAX_STOPS)
  const results = await Promise.allSettled(spotIds.map((spotId) => getTourSpot(spotId)))
  if (id !== initSeq) return
  const added = []
  const problems = []
  for (const { value: spot, reason } of results) {
    if (reason) {
      problems.push(`관광지를 경유지로 넣지 못했어요. ${messageOf(reason)}`)
      continue
    }
    const name = spot?.title || '고른 관광지'
    const stop = toStop(tourSpotToStop(spot))
    // 좌표 검사(hasCoords → 공용 지도 isValidLatLng)와 ID·이름 검사를 저장 때와 같은 기준으로 한다.
    if (!stopProblem(stop)) added.push({ name, stop })
    else if (hasCoords(stop)) problems.push(`${withTopic(name)} 경유지로 넣을 수 없는 장소예요. 아래 장소 찾기에서 직접 골라 주세요.`)
    else problems.push(`${withTopic(name)} 위치 정보가 없어 경유지로 넣지 못했어요. 아래 장소 찾기에서 직접 골라 주세요.`)
  }
  if (allIds.length > MAX_STOPS) {
    problems.push(`경유지는 ${MAX_STOPS}곳까지라 뒤의 ${allIds.length - MAX_STOPS}곳은 넣지 않았어요.`)
  }
  stops.value = added.map((a) => a.stop)
  const done =
    added.length === 1
      ? `${withObject(added[0].name)} 첫 경유지로 넣었어요. 출발지와 도착지를 골라 주세요.`
      : added.length
        ? `고른 ${added.length}곳을 경유지로 넣었어요. 출발지와 도착지를 골라 주세요.`
        : ''
  spotNotice.value = {
    text: [done, ...problems].filter(Boolean).join(' '),
    error: !added.length && results.every((r) => r.reason),
  }
}

async function loadCourse(id) {
  try {
    const course = await getCourse(props.courseId)
    if (id !== initSeq) return
    if (!course?.editable) {
      if (left) phase.value = 'blocked' // 나가지 못하고 남았을 때의 안내
      else toDetail(detailPath.value)
      return
    }
    title.value = course.title || ''
    const at = parseLocalDateTime(course.departureTime)
    timeInput.value = toInputValue(at || nextHour())
    travelMode.value = course.travelMode === 'WALK' ? 'WALK' : 'CAR'
    departure.value = toPoint(course.departure)
    arrival.value = toPoint(course.arrival)
    stops.value = sortedStops(course).map(toStop)
    target.value = 'stop'
    // 불러온 직후에는 저장된 경로를 그대로 쓴다. 입력이 바뀔 때만 다시 계산한다.
    const key = currentKey.value
    const stored = courseRoute(course)
    if (key && stored && isRouteConsistent(stored, stops.value.length)) {
      savedRoute = { key, route: stored }
      planner.set(stored, key)
    } else if (key) planner.schedule(buildRouteRequest(inputs()), key, { immediate: true })
    markReady()
  } catch (e) {
    if (id !== initSeq) return
    loadError.value = e
    // 400은 /courses/abc/edit처럼 코스 번호가 아닌 주소다
    phase.value = ['NOT_FOUND', 'FORBIDDEN'].includes(e?.code) || e?.status === 400 ? 'blocked' : 'error'
  }
}

async function init() {
  const id = ++initSeq
  left = false
  phase.value = 'loading'
  resetForm()
  if (isEdit.value) {
    await loadCourse(id)
    return
  }
  const spotIds = [...new Set([route.query.spotId].flat().filter(Boolean))]
  if (spotIds.length) await prefillSpots(spotIds, id)
  if (id !== initSeq) return
  markReady()
}

// 같은 화면 컴포넌트가 다시 쓰이는 경우(고치기 → 만들기 등)에도 courseId가 바뀌면 처음부터 준비한다.
// route.query를 지켜보지 않는다. 다른 화면으로 떠날 때 query가 바뀌어 이 화면이 다시 준비되는 일을 막는다.
watch(() => props.courseId, init, { immediate: true })
</script>

<template>
  <div class="container page editor">
    <PageHeader
      :title="isEdit ? '코스 고치기' : '코스 만들기'"
      description="출발지와 도착지를 고르고 들를 곳을 순서대로 이어 주세요."
    />

    <!-- 관광지에서 넘어온 결과. 휴대폰에서도 바로 보이게 다른 구역보다 위에 둔다 -->
    <template v-if="phase === 'ready' && spotNotice">
      <ErrorNotice v-if="spotNotice.error" class="editor__notice" :message="spotNotice.text" />
      <p v-else class="editor__notice editor__info" role="status">{{ spotNotice.text }}</p>
    </template>

    <div v-if="phase === 'loading'" class="editor__state" aria-busy="true">
      <LoadingBlock :lines="5" label="코스를 준비하는 중" />
    </div>

    <section v-else-if="phase === 'blocked'" class="editor__state" aria-labelledby="blocked-title">
      <h2 id="blocked-title" class="editor__blocked-title">고칠 수 없는 코스예요</h2>
      <p class="muted">지워졌거나 내가 만든 코스가 아니에요.</p>
      <div class="editor__state-actions">
        <BaseButton :to="MY_COURSES_PATH" variant="secondary">내 코스 목록</BaseButton>
      </div>
    </section>

    <div v-else-if="phase === 'error'" class="editor__state">
      <ErrorNotice :error="loadError" retry @retry="init" />
    </div>

    <div v-else class="editor__grid">
      <div class="editor__main">
        <VideoPlacePanel
          :can-register="!isEdit"
          :registering="registering"
          :register-error="registerError"
          @register="registerFromVideo"
          @add="addFromVideo"
          @search="searchByName"
        />

        <section class="panel" aria-labelledby="basic-title">
          <h2 id="basic-title" class="panel__title">기본 정보</h2>
          <div class="field">
            <label :for="ids.title" class="field__label">코스 이름</label>
            <input
              :id="ids.title"
              ref="titleInput"
              :value="title"
              type="text"
              class="input field__input"
              :maxlength="TITLE_MAX * 2 + 20"
              autocomplete="off"
              placeholder="예: 부암동 백사실계곡 아침 산책"
              :aria-invalid="errors.title ? 'true' : undefined"
              :aria-describedby="errors.title ? `${ids.titleError} ${ids.titleHint}` : ids.titleHint"
              @input="title = $event.target.value"
            />
            <p :id="ids.titleHint" class="field__hint">{{ titleLength }}/{{ TITLE_MAX }}자</p>
            <p v-if="errors.title" :id="ids.titleError" class="field__error" role="alert">{{ errors.title }}</p>
          </div>
          <div class="field">
            <label :for="ids.time" class="field__label">출발 시각</label>
            <input
              :id="ids.time"
              ref="timeField"
              v-model="timeInput"
              type="datetime-local"
              class="input field__input field__input--time"
              step="60"
              :aria-invalid="errors.departureTime ? 'true' : undefined"
              :aria-describedby="errors.departureTime ? ids.timeError : undefined"
            />
            <p v-if="errors.departureTime" :id="ids.timeError" class="field__error" role="alert">
              {{ errors.departureTime }}
            </p>
          </div>
          <div class="field">
            <p class="field__label" aria-hidden="true">이동 수단</p>
            <ChipGroup
              v-model="travelMode"
              label="이동 수단"
              :options="TRAVEL_MODES"
              :aria-describedby="ids.modeHint"
              @change="modeChosen = true"
            />
            <p :id="ids.modeHint" class="field__hint">거리와 시간, 지도 경로를 이 기준으로 계산해요.</p>
          </div>
        </section>

        <section class="panel" aria-labelledby="order-title">
          <h2 id="order-title" ref="stopsHeading" class="panel__title" tabindex="-1">코스 순서</h2>
          <p class="panel__desc">경유지는 {{ MAX_STOPS }}곳까지 넣을 수 있어요. 지금 {{ stops.length }}곳이에요.</p>
          <p v-if="errors.stops" :id="ids.stopsError" class="field__error" role="alert">{{ errors.stops }}</p>
          <ErrorNotice v-if="pickError" class="panel__notice" :message="pickError" />

          <CourseStopList
            class="panel__stops"
            :departure="departure"
            :arrival="arrival"
            :stops="stops"
            :legs="freshRoute ? freshRoute.legs : null"
            departure-placeholder="출발지를 골라 주세요"
            arrival-placeholder="도착지를 골라 주세요"
          >
            <template #endpoint="{ kind }">
              <div class="endpoint">
                <BaseButton
                  :ref="(c) => setControl(kind, 'choose', c)"
                  size="sm"
                  variant="secondary"
                  :aria-describedby="errors[kind] ? (kind === 'departure' ? ids.departureError : ids.arrivalError) : undefined"
                  @click="choose(kind)"
                >
                  {{ (kind === 'departure' ? departure : arrival) ? '다른 곳 찾기' : '장소 찾기' }}
                  <span class="sr-only">({{ kind === 'departure' ? '출발지' : '도착지' }})</span>
                </BaseButton>
                <p
                  v-if="errors[kind]"
                  :id="kind === 'departure' ? ids.departureError : ids.arrivalError"
                  class="field__error"
                  role="alert"
                >
                  {{ errors[kind] }}
                </p>
              </div>
            </template>
            <template #stop="{ stop, index }">
              <div class="stop-actions">
                <BaseButton
                  :ref="(c) => setControl(stop.uid, 'up', c)"
                  size="sm"
                  variant="ghost"
                  :disabled="index === 0"
                  :aria-label="`${stop.placeName} 위로`"
                  @click="move(index, -1)"
                >
                  위로
                </BaseButton>
                <BaseButton
                  :ref="(c) => setControl(stop.uid, 'down', c)"
                  size="sm"
                  variant="ghost"
                  :disabled="index === stops.length - 1"
                  :aria-label="`${stop.placeName} 아래로`"
                  @click="move(index, 1)"
                >
                  아래로
                </BaseButton>
                <BaseButton
                  :ref="(c) => setControl(stop.uid, 'remove', c)"
                  size="sm"
                  variant="ghost"
                  :aria-label="`${stop.placeName} 빼기`"
                  @click="remove(index)"
                >
                  빼기
                </BaseButton>
              </div>
            </template>
          </CourseStopList>
        </section>

        <PlaceSearchPanel
          ref="searchPanel"
          v-model:target="target"
          :stops-full="stops.length >= MAX_STOPS"
          :feedback="pickFeedback"
          @pick="onPick"
        />
      </div>

      <aside class="editor__side" aria-label="지도와 경로 요약">
        <div class="editor__map">
          <MapView :markers="markers" :polyline="polyline" :height="360" label="코스 지도" />
        </div>

        <section class="summary" aria-labelledby="summary-title">
          <h2 id="summary-title" class="summary__title">경로</h2>
          <div class="summary__status" role="status">
            <p v-if="needsTime" class="muted">출발 시각을 입력하면 경로를 계산해요.</p>
            <p v-else-if="currentKey == null" class="muted">출발지와 도착지를 고르면 경로를 계산해요.</p>
            <p v-else-if="optimizing" class="summary__busy">
              <span class="summary__spinner" aria-hidden="true"></span>추천 순서를 찾고 있어요. 길게는 20초쯤 걸려요.
            </p>
            <p v-else-if="planner.status.value === 'loading'" class="summary__busy">
              <span class="summary__spinner" aria-hidden="true"></span>경로를 계산하고 있어요. 길게는 20초쯤 걸려요.
            </p>
            <p v-else-if="freshRoute" class="summary__total">총 {{ totalText({ ...freshRoute, travelMode }) }}</p>
          </div>
          <ErrorNotice
            v-if="currentKey != null && !optimizing && planner.status.value === 'error'"
            class="summary__error"
            :error="planner.error.value"
            retry
            retry-label="경로 다시 계산"
            @retry="recalc"
          />
          <BaseButton v-else-if="showRecalc" class="summary__recalc" variant="secondary" size="sm" @click="recalc">
            경로 다시 계산
          </BaseButton>
          <p v-if="freshRoute" class="summary__note">거리와 시간은 TMAP 길 안내로 계산한 예상값이에요.</p>

          <div class="summary__optimize">
            <BaseButton
              variant="secondary"
              :disabled="!canOptimize"
              :loading="optimizing"
              :aria-describedby="ids.optimizeHint"
              @click="optimize"
            >
              순서 최적화
            </BaseButton>
            <p :id="ids.optimizeHint" class="summary__hint">
              <template v-if="travelMode === 'WALK'">경유지가 2곳 이상일 때 직선거리로 가장 짧은 순서를 추천해요.</template>
              <template v-else>
                경유지가 2곳 이상일 때 가장 짧은 순서를 추천해요. 하루에 쓸 수 있는 횟수(서비스 전체 50번)가 정해져 있어요.
              </template>
            </p>
            <ErrorNotice v-if="optimizeError" class="summary__error" :error="optimizeError" />
          </div>
        </section>

        <div class="save">
          <p v-if="routeBlockReason && !saveBlocked" :id="ids.saveHint" class="save__hint">{{ routeBlockReason }}</p>
          <ErrorNotice v-if="saveBlocked" :id="ids.saveHint" :message="saveBlocked" />
          <SaveFeedback
            class="save__error"
            name="코스"
            :error="saveError"
            :message="saveMessage"
            :question="saveQuestion"
            :path-of="(id) => `/courses/${encodeURIComponent(id)}`"
            :return-to="saveButton"
          />
          <div class="save__actions">
            <BaseButton
              ref="saveButton"
              :loading="saving"
              :aria-describedby="routeBlockReason || saveBlocked ? ids.saveHint : undefined"
              @click="save"
            >
              {{ isEdit ? '고친 내용 저장' : '코스 저장' }}
            </BaseButton>
            <BaseButton variant="ghost" :to="detailPath" @click.capture="isEdit && toDetailLink($event, detailPath)">
              취소
            </BaseButton>
          </div>
        </div>
      </aside>
    </div>

    <p class="sr-only" role="status">{{ announcement }}</p>
  </div>
</template>

<style scoped>
.editor__state {
  margin-top: 32px;
  max-width: 560px;
}

.editor__blocked-title {
  font-size: 24px;
}

.editor__state-actions {
  margin-top: 18px;
}

.editor__grid {
  margin-top: 32px;
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 32px;
  align-items: start;
}

.editor__main {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 24px;
}

.editor__side {
  min-width: 0;
  position: sticky;
  top: 24px;
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.panel {
  padding: 22px;
  border: 1px solid var(--c-line);
  border-radius: var(--r-xl);
}

.panel__title {
  font-size: 21px;
}
.panel__title:focus {
  outline: none;
}
.panel__title:focus-visible {
  outline: 3px solid var(--c-mustard);
}

.panel__desc {
  margin-top: 4px;
  font-size: var(--fs-sub);
  color: var(--c-muted);
}

.panel__notice {
  margin-top: 12px;
}

.editor__notice {
  margin-top: 20px;
}

.editor__info {
  padding: 12px 14px;
  border-radius: var(--r-md);
  background: var(--c-sage);
  font-size: var(--fs-sub);
}

.panel__stops {
  margin-top: 18px;
}

.field {
  margin-top: 16px;
}

.field__label {
  display: block;
  margin-bottom: 6px;
  font-weight: 700;
}

.field__input {
  width: 100%;
  min-height: 48px;
}

.field__input--time {
  max-width: 280px;
}

.field__hint {
  margin-top: 4px;
  font-size: var(--fs-small);
  color: var(--c-muted);
}

.field__error {
  margin-top: 6px;
  font-size: var(--fs-sub);
  color: var(--c-error);
  font-weight: 500;
}

.endpoint {
  margin-top: 6px;
}

.stop-actions {
  margin-top: 6px;
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.stop-actions :deep(.btn) {
  padding: 0 12px;
}

.editor__map {
  border-radius: var(--r-xl);
  overflow: hidden;
  background: var(--c-sage);
}

.summary {
  padding: 22px;
  border-radius: var(--r-xl);
  background: var(--c-sage);
}

.summary__title {
  font-size: 21px;
}

.summary__status {
  margin-top: 8px;
}

.summary__busy {
  display: flex;
  align-items: center;
  gap: 10px;
}

.summary__spinner {
  flex: 0 0 auto;
  width: 18px;
  height: 18px;
  border: 2px solid var(--c-line-strong);
  border-top-color: var(--c-pine);
  border-radius: 50%;
  animation: summary-spin 0.9s linear infinite;
}

.summary__total {
  font-family: var(--font-title);
  font-size: 22px;
  font-weight: 700;
}

.summary__note,
.summary__hint {
  margin-top: 6px;
  font-size: var(--fs-small);
  color: var(--c-muted);
}

.summary__error,
.summary__recalc {
  margin-top: 12px;
}

.summary__optimize {
  margin-top: 18px;
  padding-top: 16px;
  border-top: 1px solid var(--c-line);
}

.save {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.save__hint {
  font-size: var(--fs-sub);
  color: var(--c-muted);
}

.save__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

@keyframes summary-spin {
  to {
    transform: rotate(360deg);
  }
}

/* 옆 구역이 창보다 높으면 위쪽을 붙였을 때 저장 버튼이 창 아래로 잘린다. 스크롤해 끝까지 보인 뒤 아래쪽을 붙인다 */
@media (max-height: 860px) {
  .editor__side {
    align-self: end;
    top: auto;
    bottom: 24px;
  }
}

@media (max-width: 960px) {
  .editor__grid {
    grid-template-columns: 1fr;
  }
  .editor__side {
    position: static;
  }
}

@media (max-width: 640px) {
  .editor__grid {
    margin-top: 24px;
    gap: 24px;
  }
  .panel,
  .summary {
    padding: 18px;
  }
  .field__input--time {
    max-width: none;
  }
}
</style>
