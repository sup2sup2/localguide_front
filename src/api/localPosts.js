import { http } from './http'

const postPath = (postId) => `/local-posts/${encodeURIComponent(postId)}`

/**
 * @typedef {{sourceType: 'TOUR_API'|'TMAP', externalPlaceId: string, placeName: string, address: string|null, lat: number, lng: number}} PostPlace
 * @typedef {Object} LocalPost
 * @property {string} postId
 * @property {'PLACE'|'COURSE'} postType
 * @property {string} nickname
 * @property {boolean} editable 작성자일 때 true
 * @property {boolean} hidden 숨김 글. 작성자에게만 보인다
 * @property {string} regionCode
 * @property {string} regionName
 * @property {number} contentTypeId
 * @property {string} title
 * @property {string} content
 * @property {PostPlace|null} place 장소 추천일 때
 * @property {import('./courses').Course|null} course 코스 추천일 때
 * @property {Array<{fileId: string, url: string}>} images
 * @property {number} likeCount
 * @property {boolean} liked 보는 회원이 좋아요를 눌렀는지
 * @property {string} createdAt
 * @property {string} updatedAt
 *
 * @typedef {Object} PostReq
 * @property {'PLACE'|'COURSE'} [postType] 등록할 때만
 * @property {string} [regionCode] 등록할 때만. 시/군/구 5자리
 * @property {string} title
 * @property {string} content
 * @property {number} [contentTypeId] 장소 추천
 * @property {PostPlace} [place] 장소 추천
 * @property {string[]} [fileIds] 장소 추천. 사진 순서. 사진이 없어도 빈 배열을 보낸다
 * @property {string} [courseId] 코스 추천
 *
 * @typedef {Object} PostComment
 * @property {string} commentId
 * @property {string|null} parentCommentId
 * @property {string} nickname
 * @property {string} content
 * @property {boolean} deletable
 * @property {boolean} hidden
 * @property {string} createdAt
 * @property {PostComment[]} replies
 */

/** 추천 글 상세(공개). 숨김 글은 작성자가 아니면 404. @returns {Promise<LocalPost>} */
export function getLocalPost(postId) {
  return http.get(postPath(postId))
}

/** 등록(그 동네의 현지인 인증 필요). @param {PostReq} body @returns {Promise<{postId: string}>} */
export function createLocalPost(body) {
  return http.post('/local-posts', body)
}

/** 글 전체를 바꾼다. fileIds에서 빠진 사진은 서버에서도 지워진다. @param {PostReq} body @returns {Promise<LocalPost>} */
export function updateLocalPost(postId, body) {
  return http.put(postPath(postId), body)
}

/** @returns {Promise<null>} */
export function deleteLocalPost(postId) {
  return http.delete(postPath(postId))
}

/** 부를 때마다 누르기와 취소가 바뀐다. @returns {Promise<{liked: boolean, likeCount: number}>} */
export function togglePostLike(postId) {
  return http.post(`${postPath(postId)}/likes`)
}

/** 작성 순서. 답글은 각 댓글의 replies에 있다. @returns {Promise<PostComment[]>} */
export function getComments(postId) {
  return http.get(`${postPath(postId)}/comments`)
}

/** @param {{content: string, parentCommentId?: string}} body @returns {Promise<{commentId: string}>} */
export function createComment(postId, body) {
  return http.post(`${postPath(postId)}/comments`, body)
}

/** 댓글을 지우면 답글도 함께 지워진다. @returns {Promise<null>} */
export function deleteComment(commentId) {
  return http.delete(`/comments/${encodeURIComponent(commentId)}`)
}
