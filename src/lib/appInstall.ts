import { useSyncExternalStore } from 'react'
import { installMode, type InstallMode } from '../utils/installMode.ts'
import { toast } from './toast.ts'

type InstallPromptEvent = Event & { prompt: () => Promise<unknown> }

let promptEvent: InstallPromptEvent | null = null
let installed = false
const listeners = new Set<() => void>()
const notify = () => listeners.forEach((listener) => listener())

/** 설치 가능 신호는 페이지를 열 때 한 번만 오므로 화면을 그리기 전에 호출한다 */
export function startAppInstall(): void {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault() // 자동 설치 배너 대신 앱 설치 버튼을 쓴다
    promptEvent = event as InstallPromptEvent
    installed = false
    notify()
  })
  window.addEventListener('appinstalled', () => {
    promptEvent = null
    installed = true
    notify()
    toast('앱을 설치했습니다. 홈 화면에서 실행해 주세요.', 'success')
  })
}

function isStandalone(): boolean {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  )
}

function currentMode(): InstallMode {
  return installMode({
    standalone: installed || isStandalone(),
    canPrompt: promptEvent !== null,
    userAgent: navigator.userAgent,
    maxTouchPoints: navigator.maxTouchPoints,
  })
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useInstallMode(): InstallMode {
  return useSyncExternalStore(subscribe, currentMode)
}

/** 브라우저 설치 창을 띄운다. 신호는 한 번만 쓸 수 있어 취소하면 브라우저가 다시 보낼 때까지 버튼이 숨는다 */
export async function promptInstall(): Promise<void> {
  const event = promptEvent
  if (!event) return
  promptEvent = null
  notify()
  try {
    await event.prompt()
  } catch {
    toast('설치 창을 열지 못했습니다. 브라우저 메뉴에서 앱 설치를 눌러 주세요.', 'warning')
  }
}
