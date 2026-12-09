type HistoryLike = { state: unknown; pushState: (state: unknown, unused: string) => void; back: () => void }

const MARK = 'inexModal'
const marked = (state: unknown) => !!state && typeof state === 'object' && MARK in state

/**
 * 창(모달)이 열려 있는 동안 뒤로가기가 화면을 옮기지 않고 맨 위 창만 닫게 한다.
 * 창이 하나라도 열려 있으면 같은 주소의 방문 기록을 하나 끼워 두고, 모두 닫히면 걷어 낸다.
 */
export function createBackStack(history: HistoryLike, defer: (work: () => void) => void) {
  const handlers: (() => void)[] = []
  let guarded = false
  let returning = false
  let scheduled = false

  // 한 창이 닫히며 바로 다른 창이 열릴 때 기록을 뺐다 넣지 않도록 한 박자 뒤에 맞춘다
  function schedule() {
    if (scheduled) return
    scheduled = true
    defer(() => {
      scheduled = false
      if (returning) return
      if (handlers.length && !guarded) {
        guarded = true
        history.pushState({ [MARK]: true }, '')
      } else if (!handlers.length && guarded) {
        guarded = false
        // 창을 닫으면서 다른 화면으로 옮겨 갔다면 그 화면을 되돌리지 않는다
        if (marked(history.state)) {
          returning = true
          history.back()
        }
      }
    })
  }

  return {
    open(onBack: () => void): () => void {
      handlers.push(onBack)
      schedule()
      return () => {
        const at = handlers.indexOf(onBack)
        if (at >= 0) handlers.splice(at, 1)
        schedule()
      }
    },
    onPopState() {
      if (returning) {
        returning = false
      } else if (guarded) {
        guarded = false
        handlers.at(-1)?.()
      }
      schedule()
    },
  }
}
