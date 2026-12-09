import { useEffect, useRef } from 'react'
import { createBackStack } from '../utils/backStack.ts'

const stack = createBackStack(
  {
    get state() {
      return window.history.state as unknown
    },
    pushState: (state, unused) => window.history.pushState(state, unused),
    back: () => window.history.back(),
  },
  (work) => window.setTimeout(work, 0),
)
window.addEventListener('popstate', () => stack.onPopState())

/** 이 컴포넌트가 떠 있는 동안 휴대폰 뒤로가기를 누르면 화면을 옮기지 않고 onBack만 부른다 */
export function useBackClose(onBack: () => void): void {
  const ref = useRef(onBack)
  useEffect(() => {
    ref.current = onBack
  })
  useEffect(() => stack.open(() => ref.current()), [])
}
