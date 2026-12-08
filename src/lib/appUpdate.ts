import { registerSW } from 'virtual:pwa-register'
import { toast } from './toast.ts'

const AUTO_CHECK_MS = 30 * 60_000
const INSTALL_WAIT_MS = 60_000
let checking = false

export function startAppUpdates(): void {
  const updateApp = registerSW({
    onNeedRefresh() {
      if (checking) return // 직접 확인 중이면 확인창이 대신 뜬다
      toast('새 버전이 있습니다. 입력을 마친 뒤 업데이트해 주세요.', 'info', {
        label: '업데이트',
        run: () => void updateApp(true),
      })
    },
    onRegisteredSW(_url, registration) {
      // 앱을 켜 둔 채 며칠 쓰는 경우에도 새 버전을 알아챈다
      if (registration) setInterval(() => void (navigator.onLine && registration.update().catch(() => {})), AUTO_CHECK_MS)
    },
  })
}

/** 내려받는 중인 새 버전이 있으면 설치가 끝날 때까지 기다린다 */
function waitForInstall(worker: ServiceWorker): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, INSTALL_WAIT_MS)
    const done = () => {
      if (worker.state === 'installing') return
      clearTimeout(timer)
      worker.removeEventListener('statechange', done)
      resolve()
    }
    worker.addEventListener('statechange', done)
    done()
  })
}

function activate(waiting: ServiceWorker): void {
  let reloaded = false
  const reload = () => {
    if (reloaded) return
    reloaded = true
    window.location.reload()
  }
  navigator.serviceWorker.addEventListener('controllerchange', reload)
  setTimeout(reload, 4000)
  waiting.postMessage({ type: 'SKIP_WAITING' })
}

/** 캐시를 거치지 않고 서버의 index.html을 받아, 지금 실행 중인 빌드와 같은지 본다 */
async function serverHasOtherBuild(): Promise<boolean> {
  const running = document.querySelector<HTMLScriptElement>('script[type="module"][src]')?.getAttribute('src')
  const response = await fetch(`/index.html?check=${Date.now()}`, { cache: 'no-store' })
  if (!response.ok) throw new Error(String(response.status))
  return !!running && !(await response.text()).includes(running)
}

export async function checkForUpdate(): Promise<void> {
  if (!navigator.onLine) return toast('인터넷 연결을 확인해 주세요.', 'warning')
  if (checking) return
  checking = true
  try {
    const registration = await navigator.serviceWorker?.getRegistration()
    if (registration) {
      await registration.update()
      if (registration.installing) await waitForInstall(registration.installing)
      if (registration.waiting) {
        if (confirm('새 버전이 있습니다. 지금 업데이트할까요?')) activate(registration.waiting)
        return
      }
    }
    if (await serverHasOtherBuild()) {
      if (confirm('새 버전이 있습니다. 지금 업데이트할까요?')) window.location.reload()
      return
    }
    toast('현재 최신 버전입니다.', 'success')
  } catch {
    toast('업데이트를 확인하지 못했습니다. 잠시 후 다시 시도해 주세요.', 'error')
  } finally {
    checking = false
  }
}
