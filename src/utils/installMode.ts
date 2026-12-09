/**
 * 앱 설치 버튼을 누르면 할 일
 * - hidden: 이미 앱으로 실행 중이거나 설치할 수 없는 환경 → 버튼을 숨긴다
 * - prompt: 브라우저 설치 창을 바로 띄울 수 있다 (안드로이드·PC)
 * - ios: 자동 설치가 안 되어 '홈 화면에 추가' 방법을 안내한다
 * - inapp: 카카오톡 등 앱 안의 브라우저라 다른 브라우저로 열도록 안내한다
 */
export type InstallMode = 'hidden' | 'prompt' | 'ios' | 'inapp'

export type InstallEnv = {
  standalone: boolean
  canPrompt: boolean
  userAgent: string
  maxTouchPoints: number
}

const IN_APP = /KAKAOTALK|NAVER\(inapp|DaumApps|Instagram|FBAN|FBAV|\bLine\/|; wv\)/i

/** 아이패드는 Mac으로 표시되므로 터치 여부로 구분한다 */
function isIos({ userAgent, maxTouchPoints }: InstallEnv): boolean {
  return /iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1)
}

export function installMode(env: InstallEnv): InstallMode {
  if (env.standalone) return 'hidden'
  if (IN_APP.test(env.userAgent)) return 'inapp'
  if (env.canPrompt) return 'prompt'
  return isIos(env) ? 'ios' : 'hidden'
}
