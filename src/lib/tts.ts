const KEY = 'inex_tts_off'

export const isTtsOn = () => localStorage.getItem(KEY) !== '1'
export function setTtsOn(on: boolean): void {
  if (on) localStorage.removeItem(KEY)
  else localStorage.setItem(KEY, '1')
}

/** 인식 결과를 소리로 확인시켜 준다 (화면을 못 보는 실측 상황용) */
export function speak(text: string): void {
  if (!isTtsOn() || !('speechSynthesis' in window)) return
  speechSynthesis.cancel()
  const u = new SpeechSynthesisUtterance(text)
  u.lang = 'ko-KR'
  u.rate = 1.08
  speechSynthesis.speak(u)
}
