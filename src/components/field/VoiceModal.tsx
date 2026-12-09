import { Mic, Square, Volume2, VolumeX } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { parseAudio, parseText } from '../../lib/parseVoice.ts'
import { toast } from '../../lib/toast.ts'
import { isTtsOn, setTtsOn } from '../../lib/tts.ts'
import type { ScreenOptions } from '../../types/measure.ts'
import type { VoiceResult } from '../../utils/voiceParser.ts'
import { Modal, ModalButton } from '../Modal.tsx'

/* 브라우저 음성인식 API는 TypeScript 기본 타입에 없어 쓰는 부분만 선언한다 */
type SpeechResultEvent = { results: ArrayLike<ArrayLike<{ transcript: string }>> }
type SpeechRecognizer = {
  lang: string
  interimResults: boolean
  continuous: boolean
  onresult: ((e: SpeechResultEvent) => void) | null
  onerror: ((e: { error: string }) => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
  abort: () => void
}
type SpeechWindow = Window & {
  SpeechRecognition?: new () => SpeechRecognizer
  webkitSpeechRecognition?: new () => SpeechRecognizer
}
const Recognizer = (window as SpeechWindow).SpeechRecognition ?? (window as SpeechWindow).webkitSpeechRecognition
const canRecord = typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices
const MAX_RECORD_MS = 60_000

const EXAMPLES = [
  '503호 안방 팔백팔십오에 천팔백십 두개, 작은방 팔구오에 일팔팔공 한개',
  '다용도실 구백오 바이 천팔백삼십 세개, 무타공, 라벨지 부착 엑스',
  '102동 101호 거실 1085에 1880 두개, 캡색상 G, 스틱, 상하',
]

type VoiceModalProps = {
  defaultOptions: ScreenOptions
  lastUnitName: string | null
  onClose: () => void
  onResult: (result: VoiceResult) => void
}

type Mode = 'dictate' | 'record'

export function VoiceModal({ defaultOptions, lastUnitName, onClose, onResult }: VoiceModalProps) {
  const [mode, setMode] = useState<Mode>(Recognizer ? 'dictate' : 'record')
  const [phase, setPhase] = useState<'idle' | 'listening' | 'parsing'>('idle')
  const [text, setText] = useState('')
  const [tts, setTts] = useState(isTtsOn)
  const stopRef = useRef<() => void>(() => {})
  const closedRef = useRef(false)

  useEffect(() => {
    closedRef.current = false
    return () => {
      closedRef.current = true
      stopRef.current()
    }
  }, [])

  async function analyze(work: Promise<VoiceResult>, onFail: () => void) {
    setPhase('parsing')
    try {
      const result = await work
      if (closedRef.current) return
      if (result.source === 'local' && navigator.onLine) toast('AI 연결이 안 되어 기기 내 분석을 사용했습니다.')
      onResult(result)
    } catch (error) {
      console.error(error)
      if (closedRef.current) return
      setPhase('idle')
      onFail()
    }
  }

  function analyzeText(value: string) {
    const trimmed = value.trim()
    if (!trimmed) return toast('분석할 발화 내용을 입력해 주세요.', 'warning')
    void analyze(parseText(trimmed, defaultOptions, lastUnitName), () => toast('분석에 실패했습니다.', 'error'))
  }

  function startDictation() {
    if (!Recognizer) return toast('이 브라우저는 받아쓰기를 지원하지 않습니다. AI 녹음이나 직접 입력을 이용해 주세요.', 'warning')
    const rec = new Recognizer()
    let heard = ''
    rec.lang = 'ko-KR'
    rec.interimResults = true
    rec.continuous = false
    rec.onresult = (e) => {
      heard = Array.from(e.results, (r) => r[0].transcript).join(' ').trim()
      setText(heard)
    }
    rec.onerror = (e) => {
      if (e.error === 'aborted') return
      toast(
        e.error === 'not-allowed'
          ? '마이크 권한을 허용해 주세요.'
          : '음성을 인식하지 못했습니다. 다시 말하거나 직접 입력해 주세요.',
        'warning',
      )
    }
    rec.onend = () => {
      if (closedRef.current) return
      setPhase('idle')
      if (heard) analyzeText(heard)
    }
    stopRef.current = () => (closedRef.current ? rec.abort() : rec.stop())
    rec.start()
    setText('')
    setPhase('listening')
  }

  async function startRecording() {
    if (!navigator.onLine) return toast('AI 녹음은 인터넷이 필요합니다. 직접 입력을 이용해 주세요.', 'warning')
    if (!canRecord) return toast('이 브라우저는 녹음을 지원하지 않습니다.', 'warning')
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    } catch {
      return toast('마이크 권한을 허용해 주세요.', 'warning')
    }
    const release = () => stream.getTracks().forEach((t) => t.stop())
    if (closedRef.current) return release()
    const type = ['audio/webm', 'audio/mp4'].find((t) => MediaRecorder.isTypeSupported(t))
    const recorder = new MediaRecorder(stream, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: 32_000 })
    const chunks: Blob[] = []
    const timer = setTimeout(() => stopRef.current(), MAX_RECORD_MS)
    recorder.ondataavailable = (e) => chunks.push(e.data)
    recorder.onstop = () => {
      clearTimeout(timer)
      release()
      if (closedRef.current) return
      const audio = new Blob(chunks, { type: recorder.mimeType })
      void analyze(parseAudio(audio, defaultOptions, lastUnitName), () => {
        toast('AI 녹음 분석에 실패했습니다. 받아쓰기나 직접 입력으로 다시 시도해 주세요.', 'error')
        if (Recognizer) setMode('dictate')
      })
    }
    stopRef.current = () => {
      if (recorder.state !== 'inactive') recorder.stop()
    }
    recorder.start()
    setPhase('listening')
  }

  function toggleMic() {
    if (phase === 'listening') return stopRef.current()
    if (mode === 'dictate') {
      try {
        startDictation()
      } catch {
        toast('마이크를 시작할 수 없습니다.', 'error')
      }
    } else void startRecording()
  }

  const label =
    phase === 'parsing'
      ? '분석 중...'
      : phase === 'listening'
        ? mode === 'dictate'
          ? '듣고 있습니다. 말이 끝나면 자동으로 분석합니다.'
          : '녹음 중입니다. 다 말한 뒤 다시 누르세요.'
        : '마이크를 누르고 말하거나 아래에 직접 입력하세요'

  return (
    <Modal title="음성 자유 발화 입력" onClose={onClose}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-bold text-slate-500">
          기준 호수: <span className="text-indigo-700">{lastUnitName ?? '없음'}</span> (호수만 말하면 동 자동 유지)
        </p>
        <button
          type="button"
          aria-label="읽어주기 켜기/끄기"
          aria-pressed={tts}
          onClick={() => {
            setTtsOn(!tts)
            setTts(!tts)
          }}
          className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
        >
          {tts ? <Volume2 className="h-5 w-5" /> : <VolumeX className="h-5 w-5" />}
        </button>
      </div>

      <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 text-xs font-extrabold">
        {(
          [
            ['dictate', '받아쓰기'],
            ['record', 'AI 녹음'],
          ] as const
        ).map(([value, name]) => (
          <button
            key={value}
            type="button"
            disabled={phase !== 'idle'}
            onClick={() => setMode(value)}
            className={`min-h-[44px] rounded-lg py-2 ${mode === value ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-500'}`}
          >
            {name}
          </button>
        ))}
      </div>

      <div className="flex flex-col items-center py-1">
        <button
          type="button"
          onClick={toggleMic}
          disabled={phase === 'parsing'}
          aria-label={phase === 'listening' ? '마이크 중지' : '마이크 시작'}
          className={`flex h-20 w-20 items-center justify-center rounded-full text-white shadow-xl disabled:opacity-50 ${
            phase === 'listening' ? 'animate-pulse bg-rose-600' : 'bg-indigo-600 hover:bg-indigo-700'
          }`}
        >
          {phase === 'listening' ? <Square className="h-7 w-7" /> : <Mic className="h-8 w-8" />}
        </button>
        <p className="mt-2.5 text-xs font-extrabold text-slate-600">{label}</p>
      </div>

      <textarea
        rows={3}
        aria-label="발화 내용"
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={`예: ${EXAMPLES[0]}`}
        className="w-full rounded-2xl border-2 border-slate-300 p-3 text-base font-bold focus:border-indigo-600 focus:outline-none sm:text-xs"
      />

      <details className="text-xs">
        <summary className="flex min-h-[44px] cursor-pointer items-center font-extrabold text-slate-500">말하기 예시</summary>
        <div className="mt-1.5 space-y-1.5">
          {EXAMPLES.map((ex) => (
            <button
              key={ex}
              type="button"
              onClick={() => setText(ex)}
              className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-left text-xs font-semibold text-slate-700"
            >
              "{ex}"
            </button>
          ))}
        </div>
      </details>

      <div className="flex gap-2">
        <ModalButton onClick={onClose}>닫기</ModalButton>
        <ModalButton tone="primary" disabled={phase !== 'idle'} onClick={() => analyzeText(text)}>
          {phase === 'parsing' ? '분석 중...' : 'AI 분석 및 항목 나누기'}
        </ModalButton>
      </div>
    </Modal>
  )
}
