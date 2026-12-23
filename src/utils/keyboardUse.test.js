import { expect, it } from 'vitest'
import { trackKeyboardUse } from './keyboardUse'

it('Tab 키를 쓰면 표시하고, 누르거나 짚으면 지운다', () => {
  const root = document.documentElement
  trackKeyboardUse()
  const press = (key) => document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }))

  press('Enter') // 화면 자판에도 있는 키
  expect(root.hasAttribute('data-keyboard')).toBe(false)
  press('Tab')
  expect(root.hasAttribute('data-keyboard')).toBe(true)
  document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }))
  expect(root.hasAttribute('data-keyboard')).toBe(false)
})
