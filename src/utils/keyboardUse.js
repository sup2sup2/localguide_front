/**
 * 지금 Tab 키로 화면을 옮겨 다니는지를 <html data-keyboard>로 알린다. 누르거나 짚으면 지운다.
 * :focus-visible은 화면을 연 직후나 화면 자판의 Enter 뒤에도 켜져서 이것만으로는 가를 수 없다.
 * @param {Document} [doc]
 */
export function trackKeyboardUse(doc = document) {
  const root = doc.documentElement
  doc.addEventListener('keydown', (e) => e.key === 'Tab' && root.setAttribute('data-keyboard', ''), true)
  doc.addEventListener('pointerdown', () => root.removeAttribute('data-keyboard'), true)
}
