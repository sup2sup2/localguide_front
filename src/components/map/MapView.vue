<script setup>
// 공용 지도 (Leaflet + OpenStreetMap 타일, 키 불필요).
// - markers: [{ lat, lng, label?, title?, variant?: 'default'|'start'|'end' }]
// - polyline: [[lat, lng], ...] Leaflet 순서. 백엔드 routePolyline([lng, lat])은 geo.js의 toLatLngs로 바꿔서 넘긴다.
// - 마커·경로가 바뀌면 전체가 보이게 맞춘다. 점이 하나면 DEFAULT_SINGLE_ZOOM으로 가운데 둔다.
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
  /** fitBounds 여백(px) */
  fitPadding: { type: Number, default: 32 },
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
/** 휠이 이만큼(ms) 멈췄다가 다시 구르면 새로 굴린 것으로 본다 */
const WHEEL_GAP_MS = 300

const el = ref(null)
let map = null
let layer = null
let resizeObserver = null
let lastWheelAt = -Infinity
let wheelZooms = false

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

function pinIcon(marker) {
  const variant = ['start', 'end'].includes(marker.variant) ? marker.variant : 'default'
  const label = marker.label === undefined || marker.label === null ? '' : escapeHtml(marker.label)
  return L.divIcon({
    className: 'masil-pin-icon',
    html: `<span class="masil-pin masil-pin--${variant}" aria-hidden="true">${label}</span>`,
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
      zIndexOffset: m.variant === 'end' ? 1000 : i,
    })
    if (m.title) marker.bindTooltip(tooltipContent(m.title), { direction: 'top', offset: [0, -PIN_SIZE / 2] })
    marker.addTo(layer)
  })

  fitView(markers, line)
}

/** 마커와 경로가 모두 보이게 맞춘다. 점이 하나면 그 점을 가운데 둔다. */
function fitView(markers = validMarkers(), line = validLine()) {
  if (!map) return
  const points = [...markers.map((m) => [m.lat, m.lng]), ...line]
  if (points.length === 0) {
    map.setView(DEFAULT_CENTER, DEFAULT_ZOOM)
  } else if (points.length === 1 || points.every((p) => p[0] === points[0][0] && p[1] === points[0][1])) {
    map.setView(points[0], DEFAULT_SINGLE_ZOOM)
  } else {
    map.fitBounds(L.latLngBounds(points), {
      padding: [props.fitPadding, props.fitPadding],
      maxZoom: MAX_FIT_ZOOM,
    })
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

onMounted(() => {
  map = L.map(el.value, {
    scrollWheelZoom: true, // 어떤 휠을 받을지는 onWheel에서 거른다
    zoomControl: true,
    attributionControl: true,
  })
  L.tileLayer(TILE_URL, { attribution: ATTRIBUTION, maxZoom: 19 }).addTo(map)
  layer = L.layerGroup().addTo(map)
  render()
  // 지도(Leaflet)보다 먼저 받아야 거를 수 있다
  window.addEventListener('wheel', onWheel, { capture: true, passive: true })

  // 부모 레이아웃이 바뀌어 크기가 달라지면 타일을 다시 맞춘다.
  // 숨겨진 자리(폭·높이 0)에서 마운트됐다가 보이게 되면 그때 다시 전체가 보이게 맞춘다(접힘, 탭 안 지도).
  if (typeof ResizeObserver !== 'undefined') {
    let wasEmpty = !(el.value.clientWidth > 0 && el.value.clientHeight > 0)
    resizeObserver = new ResizeObserver((entries) => {
      if (!map) return
      const rect = entries[entries.length - 1]?.contentRect
      const empty = !(rect && rect.width > 0 && rect.height > 0)
      map.invalidateSize()
      if (wasEmpty && !empty) fitView()
      wasEmpty = empty
    })
    resizeObserver.observe(el.value)
  }
})

watch(() => [props.markers, props.polyline], render, { deep: true })

onBeforeUnmount(() => {
  window.removeEventListener('wheel', onWheel, { capture: true })
  resizeObserver?.disconnect()
  resizeObserver = null
  map?.remove()
  map = null
  layer = null
})
</script>

<template>
  <div ref="el" class="map-view" role="region" :aria-label="label" :style="style"></div>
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

.masil-pin--end {
  background: var(--c-mustard);
  color: var(--c-ink);
}

.masil-pin--start {
  background: var(--c-pine-dark);
}
</style>
