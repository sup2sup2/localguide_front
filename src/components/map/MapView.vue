<script setup>
// 공용 지도 (Leaflet + OpenStreetMap 타일, 키 불필요).
// - markers: [{ lat, lng, label?, name?, title?, variant?: 'default'|'start'|'end' }]
//   label은 핀 안의 글자, name은 핀 옆에 늘 보이는 장소 이름, title은 마우스를 올리면 보이는 설명이다.
// - polyline: [[lat, lng], ...] Leaflet 순서. 백엔드 routePolyline([lng, lat])은 geo.js의 toLatLngs로 바꿔서 넘긴다.
// - 마커·경로가 바뀌면 전체가 보이게 맞춘다. 점이 하나면 DEFAULT_SINGLE_ZOOM으로 가운데 둔다.
//   맞춘 뒤 사용자가 옮기거나 확대하지 않았으면, 폭이 바뀔 때(기기를 접거나 돌릴 때 등)도 다시 맞춘다.
// - 터치는 한 손가락이면 페이지를 내리고, 두 손가락이면 지도를 옮기거나 확대한다. 마우스는 그대로 끌어서 옮긴다.
// - 지도 내용은 화면의 텍스트(주소, 경유지 목록)로도 따로 보여 준다는 전제다.
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { isValidLatLng } from './geo'

const props = defineProps({
  markers: { type: Array, default: () => [] },
  polyline: { type: Array, default: () => [] },
  /** 숫자면 px */
  height: { type: [Number, String], default: 320 },
  /** fitBounds 여백(px). 위쪽은 출발·도착 핀이 잘리지 않게 더 둔다 */
  fitPadding: { type: Number, default: 24 },
  /** 지도 영역 이름(role=region) */
  label: { type: String, default: '지도' },
})

const TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'
const ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
const DEFAULT_CENTER = [37.5665, 126.978] // 서울시청
const DEFAULT_ZOOM = 11
const DEFAULT_SINGLE_ZOOM = 16
const MAX_FIT_ZOOM = 17
const PIN_SIZE = 30
/** 출발·도착 핀은 끝이 자리를 가리키도록 위로 올라가 있다(핀 높이 + 꼬리, MapView의 CSS와 맞춘다) */
const FLAG_HEIGHT = 38
/** 장소 이름을 놓아 보는 순서 */
const NAME_SIDES = ['bottom', 'right', 'left', 'top']
/** 휠이 이만큼(ms) 멈췄다가 다시 구르면 새로 굴린 것으로 본다 */
const WHEEL_GAP_MS = 300
/** 한 손가락이 이만큼(px) 움직이면 가로로 끄는지 세로로 넘기는지 정한다 */
const TOUCH_SLOP = 10
/** 한 손가락으로 이만큼(ms) 누르고 있으면 지도를 옮기려는 것으로 본다 */
const TOUCH_HOLD_MS = 600
const HINT_MS = 1800

const el = ref(null)
let map = null
let layer = null
let resizeObserver = null
let lastWheelAt = -Infinity
let wheelZooms = false
/** fitView가 지도를 옮기는 중이다. 이때의 움직임은 사용자가 옮긴 것이 아니다 */
let fitting = false
let movedByUser = false

const style = computed(() => ({
  height: typeof props.height === 'number' ? `${props.height}px` : props.height,
}))

function escapeHtml(value) {
  return String(value).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  )
}

function validMarkers() {
  return (Array.isArray(props.markers) ? props.markers : []).filter((m) => m && isValidLatLng(m.lat, m.lng))
}

function validLine() {
  return (Array.isArray(props.polyline) ? props.polyline : []).filter(
    (p) => Array.isArray(p) && isValidLatLng(p[0], p[1]),
  )
}

function variantOf(marker) {
  return ['start', 'end'].includes(marker.variant) ? marker.variant : 'default'
}

function pinIcon(marker) {
  const label = marker.label === undefined || marker.label === null ? '' : escapeHtml(marker.label)
  const name = marker.name ? `<span class="masil-pin__name">${escapeHtml(marker.name)}</span>` : ''
  return L.divIcon({
    className: 'masil-pin-icon',
    html: `<span class="masil-pin masil-pin--${variantOf(marker)}" aria-hidden="true">${label}${name}</span>`,
    iconSize: [PIN_SIZE, PIN_SIZE],
    iconAnchor: [PIN_SIZE / 2, PIN_SIZE / 2],
  })
}

// Leaflet은 문자열 툴팁을 innerHTML로 넣는다. 장소 이름에 태그가 섞여도 글자로만 보이게
// textContent로 채운 요소를 넘긴다(bindPopup 등 HTML을 받는 API에도 문자열을 넘기지 않는다).
function tooltipContent(title) {
  const span = document.createElement('span')
  span.textContent = String(title)
  return span
}

function render() {
  if (!map || !layer) return
  layer.clearLayers()

  const line = validLine()
  if (line.length >= 2) {
    L.polyline(line, { color: '#2f5d50', weight: 5, opacity: 0.85 }).addTo(layer)
  }

  const markers = validMarkers()
  markers.forEach((m, i) => {
    const marker = L.marker([m.lat, m.lng], {
      icon: pinIcon(m),
      // 마커를 눌러도 하는 일이 없으므로 탭 이동 대상에서 뺀다
      keyboard: false,
      zIndexOffset: variantOf(m) === 'default' ? i : 1000,
    })
    const pinTop = variantOf(m) === 'default' ? PIN_SIZE / 2 : FLAG_HEIGHT
    if (m.title) marker.bindTooltip(tooltipContent(m.title), { direction: 'top', offset: [0, -pinTop] })
    marker.addTo(layer)
  })

  movedByUser = false
  fitView({ markers, line })
  // 처음에는 지도의 moveend가 끝난 뒤에 마커가 생긴다
  placeNames()
}

/** 마커와 경로가 모두 보이게 맞춘다. 점이 하나면 그 점을 가운데 둔다. */
function fitView({ markers = validMarkers(), line = validLine(), animate } = {}) {
  if (!map) return
  fitting = true // 다 옮기면 moveend에서 푼다
  const points = [...markers.map((m) => [m.lat, m.lng]), ...line]
  if (points.length === 0) {
    map.setView(DEFAULT_CENTER, DEFAULT_ZOOM, { animate })
  } else if (points.length === 1 || points.every((p) => p[0] === points[0][0] && p[1] === points[0][1])) {
    map.setView(points[0], DEFAULT_SINGLE_ZOOM, { animate })
  } else {
    map.fitBounds(L.latLngBounds(points), {
      paddingTopLeft: [props.fitPadding, props.fitPadding + FLAG_HEIGHT - PIN_SIZE / 2],
      paddingBottomRight: [props.fitPadding, props.fitPadding],
      maxZoom: MAX_FIT_ZOOM,
      animate,
    })
  }
}

function overlaps(a, b) {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
}

/**
 * 장소 이름을 지도 안에 다 보이고 다른 핀·이름·지도 버튼과 겹치지 않는 쪽에 놓는다.
 * 자리가 없으면 잘린 글자를 보이지 않고 숨긴다. 확대하면 자리가 나고, 핀에 마우스를 올리면 툴팁으로도 볼 수 있다.
 */
function placeNames() {
  if (!el.value) return
  const frame = el.value.getBoundingClientRect()
  const inFrame = (r) =>
    r.left >= frame.left && r.right <= frame.right && r.top >= frame.top && r.bottom <= frame.bottom
  // 확대 버튼과 출처 표기도 가리지 않는다
  const taken = [...el.value.querySelectorAll('.masil-pin, .leaflet-control')].map((e) => e.getBoundingClientRect())
  const names = [...el.value.querySelectorAll('.masil-pin__name')]
  const isStop = (name) => name.parentElement.classList.contains('masil-pin--default')
  // 출발·도착 이름이 먼저 자리를 잡는다
  for (const name of [...names.filter((n) => !isStop(n)), ...names.filter(isStop)]) {
    const spot = NAME_SIDES.map((side) => {
      name.dataset.side = side
      return { side, rect: name.getBoundingClientRect() }
    }).find(({ rect }) => inFrame(rect) && !taken.some((t) => overlaps(t, rect)))
    name.classList.toggle('is-hidden', !spot)
    if (!spot) continue
    name.dataset.side = spot.side
    taken.push(spot.rect)
  }
}

/**
 * 지도 위에서 굴리기 시작한 휠만 지도를 확대·축소한다.
 * 페이지를 내리다가 지도가 커서 밑으로 들어온 경우에는 휠을 지도에 넘기지 않아 스크롤이 이어진다.
 * 브라우저가 이미 페이지 스크롤에 쓴 휠은 취소할 수 없는(cancelable이 false) 이벤트로 온다.
 */
function onWheel(e) {
  const onMap = !!el.value?.contains(e.target)
  if (e.timeStamp - lastWheelAt > WHEEL_GAP_MS) wheelZooms = onMap && e.cancelable
  lastWheelAt = e.timeStamp
  if (onMap && !wheelZooms) e.stopPropagation()
}

// ----- 터치 -----
const hintShown = ref(false)
let hintTimer = 0
let holdTimer = 0
/** 한 손가락을 댄 자리. 방향이 정해졌거나 손가락이 둘이면 null */
let touchFrom = null

function showHint() {
  endTouch()
  hintShown.value = true
  clearTimeout(hintTimer)
  hintTimer = setTimeout(hideHint, HINT_MS)
}

function hideHint() {
  clearTimeout(hintTimer)
  hintShown.value = false
}

function endTouch() {
  clearTimeout(holdTimer)
  touchFrom = null
}

/** 한 손가락 터치는 지도에 넘기지 않아 페이지가 스크롤되게 한다. 누르기(click)는 그대로 전달된다. */
function onTouchStart(e) {
  endTouch()
  if (e.touches.length !== 1) {
    hideHint()
    return
  }
  e.stopPropagation()
  if (e.target.closest?.('.leaflet-control')) return
  touchFrom = { x: e.touches[0].clientX, y: e.touches[0].clientY }
  holdTimer = setTimeout(showHint, TOUCH_HOLD_MS)
}

/** 지도를 옮기려는 것으로 보일 때(가로로 끌거나 누르고 있을 때)만 안내한다. 세로로 넘길 때는 방해하지 않는다. */
function onTouchMove(e) {
  if (!touchFrom) return
  const dx = Math.abs(e.touches[0].clientX - touchFrom.x)
  const dy = Math.abs(e.touches[0].clientY - touchFrom.y)
  if (Math.max(dx, dy) < TOUCH_SLOP) return
  if (dx > dy) showHint()
  else endTouch()
}

onMounted(() => {
  map = L.map(el.value, {
    scrollWheelZoom: true, // 어떤 휠을 받을지는 onWheel에서 거른다
    zoomControl: false, // 버튼 이름을 한국어로 넣으려고 따로 붙인다
    attributionControl: true,
  })
  L.control.zoom({ zoomInTitle: '지도 확대', zoomOutTitle: '지도 축소' }).addTo(map)
  L.tileLayer(TILE_URL, { attribution: ATTRIBUTION, maxZoom: 19 }).addTo(map)
  layer = L.layerGroup().addTo(map)
  // 확대·축소가 끝나도 moveend가 온다
  map.on('moveend', placeNames)
  map.on('movestart', () => {
    if (!fitting) movedByUser = true
  })
  map.on('moveend', () => {
    fitting = false
  })
  render()
  // 지도(Leaflet)보다 먼저 받아야 거를 수 있다
  window.addEventListener('wheel', onWheel, { capture: true, passive: true })

  // 부모 레이아웃이 바뀌어 크기가 달라지면 타일을 다시 맞춘다.
  // 폭이 바뀌거나(기기를 접고 펼 때, 돌릴 때) 숨겨진 자리(폭·높이 0)에서 보이게 되면 다시 전체가 보이게 맞춘다.
  // 사용자가 옮긴 지도와, 높이만 바뀐 경우(화면 자판, 주소창)는 가운데를 그대로 둔다.
  if (typeof ResizeObserver !== 'undefined') {
    let wasEmpty = !(el.value.clientWidth > 0 && el.value.clientHeight > 0)
    let lastWidth = el.value.clientWidth
    resizeObserver = new ResizeObserver((entries) => {
      if (!map) return
      const rect = entries[entries.length - 1]?.contentRect
      const empty = !(rect && rect.width > 0 && rect.height > 0)
      map.invalidateSize()
      if (!empty) {
        const widthChanged = Math.abs(rect.width - lastWidth) >= 1
        if (!movedByUser && (wasEmpty || widthChanged)) fitView({ animate: false })
        lastWidth = rect.width
      }
      wasEmpty = empty
    })
    resizeObserver.observe(el.value)
  }
})

watch(() => [props.markers, props.polyline], render, { deep: true })

onBeforeUnmount(() => {
  window.removeEventListener('wheel', onWheel, { capture: true })
  endTouch()
  clearTimeout(hintTimer)
  resizeObserver?.disconnect()
  resizeObserver = null
  map?.remove()
  map = null
  layer = null
})
</script>

<template>
  <div
    ref="el"
    class="map-view"
    role="region"
    :aria-label="label"
    :style="style"
    @touchstart.capture.passive="onTouchStart"
    @touchmove.passive="onTouchMove"
    @touchend.passive="endTouch"
    @touchcancel.passive="endTouch"
  >
    <!-- 손가락으로 만지는 사람에게만 필요한 안내라 보조기기에는 읽히지 않게 한다 -->
    <p v-if="hintShown" class="map-view__hint" aria-hidden="true">지도를 움직이려면 두 손가락을 쓰세요</p>
  </div>
</template>

<style scoped>
.map-view {
  width: 100%;
  border-radius: var(--r-lg);
  overflow: hidden;
  background: var(--c-sage);
  /* Leaflet 패널(z-index 400~1000)이 머리글 메뉴 위로 올라오지 않게 쌓임 맥락을 만든다 */
  position: relative;
  z-index: 0;
}

/* Leaflet은 none으로 막는다. 한 손가락 스크롤은 브라우저가 하게 두고, 두 손가락 확대만 지도가 맡는다 */
.map-view.leaflet-touch-drag.leaflet-touch-zoom {
  touch-action: pan-x pan-y;
}

.map-view :deep(.leaflet-control-zoom a) {
  width: var(--tap);
  height: var(--tap);
  line-height: var(--tap);
}

/* 출처 표기 위에 작게 띄운다 */
.map-view__hint {
  position: absolute;
  left: 50%;
  bottom: 32px;
  z-index: 1000;
  width: max-content;
  max-width: calc(100% - 24px);
  padding: 6px 14px;
  border-radius: var(--r-pill);
  background: rgba(34, 48, 43, 0.88);
  color: var(--c-white);
  font-size: var(--fs-small);
  text-align: center;
  transform: translateX(-50%);
  pointer-events: none;
}
</style>

<style>
/* divIcon 안의 HTML은 Vue 범위 밖에서 그려지므로 전역 스타일로 둔다 */
.masil-pin-icon {
  background: none;
  border: 0;
}

.masil-pin {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  border-radius: 50%;
  border: 2px solid var(--c-white);
  background: var(--c-pine);
  color: var(--c-white);
  font-family: var(--font-body);
  font-size: 13px;
  font-weight: 700;
  line-height: 1;
  box-shadow: 0 1px 4px rgba(34, 48, 43, 0.35);
}

/* 출발·도착: 글자가 든 말풍선. 꼬리 끝이 그 자리를 가리킨다 */
.masil-pin--start,
.masil-pin--end {
  --pin-bg: var(--c-pine-dark);
  position: absolute;
  left: 50%;
  bottom: calc(50% + 8px);
  transform: translateX(-50%);
  width: max-content;
  min-width: 48px;
  padding: 0 11px;
  border-radius: 15px;
  background: var(--pin-bg);
  font-size: 14px;
}

.masil-pin--end {
  --pin-bg: var(--c-mustard);
  color: var(--c-ink);
}

.masil-pin--start::before,
.masil-pin--end::before,
.masil-pin--start::after,
.masil-pin--end::after {
  content: '';
  position: absolute;
  left: 50%;
  transform: translateX(-50%);
  border-style: solid;
  border-color: transparent;
  border-bottom-width: 0;
}

/* 흰 테두리 */
.masil-pin--start::before,
.masil-pin--end::before {
  top: 100%;
  border-width: 10px 9px 0;
  border-top-color: var(--c-white);
}

.masil-pin--start::after,
.masil-pin--end::after {
  top: calc(100% - 1px);
  border-width: 8px 7px 0;
  border-top-color: var(--pin-bg);
}

.masil-pin__name {
  --gap: 5px;
  position: absolute;
  max-width: 132px;
  padding: 2px 6px;
  border-radius: 6px;
  background: rgba(255, 255, 255, 0.92);
  color: var(--c-ink);
  font-size: 12px;
  font-weight: 700;
  line-height: 1.4;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  box-shadow: 0 1px 3px rgba(34, 48, 43, 0.25);
}

.masil-pin__name,
.masil-pin__name[data-side='bottom'] {
  top: calc(100% + var(--gap));
  left: 50%;
  transform: translateX(-50%);
}

/* 꼬리와 자리를 가리지 않게 더 내린다 */
.masil-pin--start .masil-pin__name,
.masil-pin--end .masil-pin__name {
  --gap: 13px;
}

.masil-pin__name[data-side='top'] {
  top: auto;
  bottom: calc(100% + 5px);
}

.masil-pin__name[data-side='right'],
.masil-pin__name[data-side='left'] {
  top: 50%;
  left: calc(100% + 5px);
  transform: translateY(-50%);
}

.masil-pin__name[data-side='left'] {
  left: auto;
  right: calc(100% + 5px);
}

.masil-pin__name.is-hidden {
  visibility: hidden;
}
</style>
