<script setup>
// 추천 글과 투어 사진 고르기. 사진을 더하고, 순서를 바꾸고, 뺀다.
// 새 사진은 여기서 올리지 않는다. 미리 올리면 글쓰기를 그만둘 때 서버에 파일이 남으므로 저장할 때 부모가 올린다.
// 남아 있는 미리보기 주소(preview)는 화면이 끝날 때 부모가 해제한다.
import { nextTick, ref } from 'vue'
import { moveItem } from '@/components/courses/courseModel'
import BaseButton from '@/components/common/BaseButton.vue'
import ErrorNotice from '@/components/common/ErrorNotice.vue'
import PostPhoto from './PostPhoto.vue'
import { MAX_PHOTOS, PHOTO_ACCEPT, newPhotoKey, photoProblem } from './postModel'

const props = defineProps({
  /** v-model. [{ key, fileId: string|null, file: File|null, preview: string|null }] */
  modelValue: { type: Array, required: true },
  disabled: { type: Boolean, default: false },
})

const emit = defineEmits(['update:modelValue'])

const fileInput = ref(null)
const addButton = ref(null)
const problems = ref([])
const announcement = ref('')
const buttons = new Map()

function setButton(key, kind, button) {
  if (button) buttons.set(`${key}:${kind}`, button.$el)
  else buttons.delete(`${key}:${kind}`)
}

function focusFirst(...elements) {
  elements.find((el) => el && !el.disabled)?.focus()
}

function onFiles(event) {
  const files = [...event.target.files]
  event.target.value = '' // 같은 파일을 다시 골라도 change가 나게 한다
  const next = [...props.modelValue]
  problems.value = []
  for (const file of files) {
    const problem = photoProblem(file)
    if (problem) {
      problems.value.push(problem)
    } else if (next.length >= MAX_PHOTOS) {
      problems.value.push(`사진은 ${MAX_PHOTOS}장까지 올릴 수 있어요.`)
      break
    } else {
      next.push({ key: newPhotoKey(), fileId: null, file, preview: URL.createObjectURL(file) })
    }
  }
  const added = next.length - props.modelValue.length
  if (!added) return
  emit('update:modelValue', next)
  announcement.value = `사진 ${added}장을 더했어요. 모두 ${next.length}장이에요.`
}

async function move(index, delta) {
  const { key } = props.modelValue[index]
  emit('update:modelValue', moveItem(props.modelValue, index, index + delta))
  announcement.value = `사진을 ${index + delta + 1}번째로 옮겼어요.`
  await nextTick()
  const [same, other] = delta < 0 ? ['up', 'down'] : ['down', 'up']
  focusFirst(buttons.get(`${key}:${same}`), buttons.get(`${key}:${other}`))
}

async function remove(index) {
  const photo = props.modelValue[index]
  if (photo.preview) URL.revokeObjectURL(photo.preview)
  const next = props.modelValue.filter((p) => p !== photo)
  problems.value = []
  emit('update:modelValue', next)
  announcement.value = `사진을 뺐어요. ${next.length}장 남았어요.`
  await nextTick()
  const neighbor = next[index] || next[index - 1]
  focusFirst(neighbor && buttons.get(`${neighbor.key}:remove`), addButton.value?.$el)
}
</script>

<template>
  <div class="photos">
    <ul v-if="modelValue.length" class="photos__list" role="list">
      <li v-for="(photo, i) in modelValue" :key="photo.key" class="photos__item">
        <div class="photos__frame">
          <img v-if="photo.preview" class="photos__img" :src="photo.preview" :alt="`${i + 1}번째 사진: ${photo.file.name}`" />
          <PostPhoto v-else class="photos__img" :file-id="photo.fileId" :alt="`${i + 1}번째 사진`" :zoom="false" />
        </div>
        <div class="photos__tools">
          <BaseButton
            :ref="(b) => setButton(photo.key, 'up', b)"
            size="sm"
            variant="ghost"
            :disabled="disabled || i === 0"
            :aria-label="`${i + 1}번째 사진 앞으로`"
            @click="move(i, -1)"
          >
            앞으로
          </BaseButton>
          <BaseButton
            :ref="(b) => setButton(photo.key, 'down', b)"
            size="sm"
            variant="ghost"
            :disabled="disabled || i === modelValue.length - 1"
            :aria-label="`${i + 1}번째 사진 뒤로`"
            @click="move(i, 1)"
          >
            뒤로
          </BaseButton>
          <BaseButton
            :ref="(b) => setButton(photo.key, 'remove', b)"
            size="sm"
            variant="ghost"
            :disabled="disabled"
            :aria-label="`${i + 1}번째 사진 빼기`"
            @click="remove(i)"
          >
            빼기
          </BaseButton>
        </div>
      </li>
    </ul>

    <input ref="fileInput" type="file" multiple hidden tabindex="-1" :accept="PHOTO_ACCEPT" @change="onFiles" />
    <BaseButton
      ref="addButton"
      variant="secondary"
      :disabled="disabled || modelValue.length >= MAX_PHOTOS"
      @click="fileInput.click()"
    >
      사진 추가 ({{ modelValue.length }}/{{ MAX_PHOTOS }})
    </BaseButton>
    <ErrorNotice v-for="p in problems" :key="p" :message="p" />
    <p class="sr-only" role="status">{{ announcement }}</p>
  </div>
</template>

<style scoped>
.photos {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 12px;
}

.photos__list {
  width: 100%;
  margin: 0;
  padding: 0;
  list-style: none;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 200px), 1fr));
  gap: 14px;
}

.photos__frame {
  aspect-ratio: 4 / 3;
  border-radius: var(--r-md);
  overflow: hidden;
  background: var(--c-tint-local);
}

.photos__img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.photos__tools {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
}

.photos__tools :deep(.btn) {
  padding: 0 8px;
}

/* 휴대폰에서도 두 장씩 보이게 한다. 버튼은 44px 아래로 줄이지 않고, 모자라면 "빼기"가 다음 줄을 채운다 */
@media (max-width: 640px) {
  .photos__list {
    grid-template-columns: repeat(auto-fill, minmax(min(100%, max(120px, 30%)), 1fr));
    gap: 12px 8px;
  }

  .photos__tools :deep(.btn) {
    flex: 1 0 auto;
    min-width: var(--tap);
    padding: 0;
  }
}
</style>
