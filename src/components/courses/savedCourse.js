import { getCourse } from '@/api/courses'
import { getMyCourses } from '@/api/users'
import { isSavedCourse } from './courseModel'

/** 응답을 받지 못한 새 코스를 내 코스에서 찾는 방법(savedCheck.js의 kind) */
export const savedCourseKind = {
  list: () => getMyCourses(),
  detail: (id) => getCourse(id),
  idOf: (c) => c.courseId,
  similar: (row, body) => row.title === body.title && row.stopCount === body.stops.length,
  matches: isSavedCourse,
}
