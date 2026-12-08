import { useCallback, useEffect, useRef, useState, type MouseEvent, type PointerEvent } from 'react'

const MIN_SCALE = 0.5
const MAX_SCALE = 5
const STEP = 0.25
const WHEEL_NOTCH = 50
const FIT = { scale: 1, x: 0, y: 0, smooth: true }

type Point = { x: number; y: number }
type Gesture = { kind: 'draw' | 'pan' | 'pinch' | 'done' }
export type CanvasMode = 'pen' | 'pan'

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n))

/**
 * 사진 캔버스의 확대·이동·마킹. 확대와 이동은 CSS transform으로만 하므로
 * 캔버스 픽셀(저장되는 사진)은 항상 원본 해상도 그대로다.
 */
export function usePhotoCanvas(canDraw: boolean) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const areaRef = useRef<HTMLDivElement>(null)
  const imageRef = useRef<HTMLImageElement | null>(null)
  const strokes = useRef<Point[][]>([])
  const pointers = useRef(new Map<number, Point>())
  const gesture = useRef<Gesture | null>(null)
  const spaceHeld = useRef(false)
  const viewRef = useRef(FIT)
  const [view, setView] = useState(FIT)
  const [mode, setMode] = useState<CanvasMode>(canDraw ? 'pen' : 'pan')
  const [dirty, setDirty] = useState(false)
  const [panning, setPanning] = useState(false)

  const apply = useCallback((scale: number, x: number, y: number, smooth: boolean) => {
    const canvas = canvasRef.current
    const area = areaRef.current
    if (!canvas || !area) return
    // 사진이 화면 밖으로 완전히 사라지지 않게 가장자리를 남긴다
    const limitX = Math.max(0, (canvas.offsetWidth * scale + area.clientWidth) / 2 - 60)
    const limitY = Math.max(0, (canvas.offsetHeight * scale + area.clientHeight) / 2 - 60)
    viewRef.current = { scale, x: clamp(x, -limitX, limitX), y: clamp(y, -limitY, limitY), smooth }
    setView(viewRef.current)
  }, [])

  /** at(화면 좌표) 아래의 지점이 움직이지 않도록 확대·축소한다. 없으면 가운데 기준. */
  const zoomTo = useCallback(
    (nextScale: number, at?: Point, moved: Point = { x: 0, y: 0 }, smooth = true) => {
      const rect = areaRef.current?.getBoundingClientRect()
      if (!rect) return
      const v = viewRef.current
      const scale = clamp(nextScale, MIN_SCALE, MAX_SCALE)
      const px = at ? at.x - rect.left - rect.width / 2 : 0
      const py = at ? at.y - rect.top - rect.height / 2 : 0
      const ratio = scale / v.scale
      apply(scale, px - (px - v.x) * ratio + moved.x, py - (py - v.y) * ratio + moved.y, smooth)
    },
    [apply],
  )

  const zoomStep = useCallback(
    (direction: 1 | -1, at?: Point) => {
      const next = viewRef.current.scale / STEP + direction
      zoomTo((direction > 0 ? Math.floor(next + 1e-6) : Math.ceil(next - 1e-6)) * STEP, at)
    },
    [zoomTo],
  )

  // React의 onWheel은 passive라 페이지 스크롤을 막을 수 없어 직접 연결한다
  useEffect(() => {
    const area = areaRef.current
    if (!area) return
    let turned = 0
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      turned += e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY
      if (Math.abs(turned) < WHEEL_NOTCH) return
      zoomStep(turned < 0 ? 1 : -1, { x: e.clientX, y: e.clientY })
      turned = 0
    }
    area.addEventListener('wheel', onWheel, { passive: false })
    return () => area.removeEventListener('wheel', onWheel)
  }, [zoomStep])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'Space') return
      e.preventDefault() // 방금 누른 툴바 버튼이 다시 눌리지 않게 한다
      spaceHeld.current = e.type === 'keydown'
    }
    const release = () => {
      spaceHeld.current = false
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('keyup', onKey)
    window.addEventListener('blur', release)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('keyup', onKey)
      window.removeEventListener('blur', release)
    }
  }, [])

  const paint = useCallback(() => {
    const canvas = canvasRef.current
    const img = imageRef.current
    if (!canvas || !img) return
    canvas.width = img.naturalWidth
    canvas.height = img.naturalHeight
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(img, 0, 0)
    ctx.strokeStyle = '#ef4444'
    ctx.lineWidth = Math.max(4, Math.round(img.naturalWidth / 120))
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    for (const [first, ...rest] of strokes.current) {
      ctx.beginPath()
      ctx.moveTo(first.x, first.y)
      for (const p of rest) ctx.lineTo(p.x, p.y)
      ctx.stroke()
    }
    setDirty(strokes.current.length > 0)
  }, [])

  const setImage = useCallback(
    (img: HTMLImageElement) => {
      imageRef.current = img
      paint()
    },
    [paint],
  )

  const clear = useCallback(() => {
    strokes.current = []
    paint()
  }, [paint])

  /** 화면 좌표 → 사진 픽셀. rect에는 현재 확대·이동이 이미 반영되어 있다. */
  function toPixel(e: { clientX: number; clientY: number }): Point {
    const canvas = canvasRef.current!
    const rect = canvas.getBoundingClientRect()
    return { x: ((e.clientX - rect.left) * canvas.width) / rect.width, y: ((e.clientY - rect.top) * canvas.height) / rect.height }
  }

  function dropStroke() {
    strokes.current.pop()
    paint()
  }

  function onPointerDown(e: PointerEvent<HTMLDivElement>) {
    if (!imageRef.current || (e.pointerType === 'mouse' && e.button > 1)) return
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })

    if (pointers.current.size === 2) {
      // 핀치하려고 먼저 닿은 손가락이 남긴 점·선은 지운다
      if (gesture.current?.kind === 'draw') dropStroke()
      gesture.current = { kind: 'pinch' }
    } else if (pointers.current.size === 1) {
      const pan = mode === 'pan' || !canDraw || spaceHeld.current || e.button === 1
      gesture.current = { kind: pan ? 'pan' : 'draw' }
      setPanning(pan)
      if (!pan) {
        const p = toPixel(e)
        strokes.current.push([p])
        const ctx = canvasRef.current!.getContext('2d')!
        ctx.beginPath()
        ctx.moveTo(p.x, p.y)
      }
    }
  }

  function onPointerMove(e: PointerEvent<HTMLDivElement>) {
    const before = pointers.current.get(e.pointerId)
    if (!before) return
    const now = { x: e.clientX, y: e.clientY }
    const v = viewRef.current
    switch (gesture.current?.kind) {
      case 'draw': {
        const p = toPixel(e)
        strokes.current.at(-1)!.push(p)
        const ctx = canvasRef.current!.getContext('2d')!
        ctx.lineTo(p.x, p.y)
        ctx.stroke()
        break
      }
      case 'pan':
        apply(v.scale, v.x + now.x - before.x, v.y + now.y - before.y, false)
        break
      case 'pinch': {
        const ids = [...pointers.current.keys()].slice(0, 2)
        const otherId = ids.find((id) => id !== e.pointerId)
        if (!ids.includes(e.pointerId) || otherId === undefined) break
        const other = pointers.current.get(otherId)!
        const gap = (a: Point) => Math.max(1, Math.hypot(a.x - other.x, a.y - other.y))
        const mid = { x: (before.x + other.x) / 2, y: (before.y + other.y) / 2 }
        zoomTo((v.scale * gap(now)) / gap(before), mid, { x: (now.x - before.x) / 2, y: (now.y - before.y) / 2 }, false)
        break
      }
    }
    pointers.current.set(e.pointerId, now)
  }

  function onPointerEnd(e: PointerEvent<HTMLDivElement>) {
    if (!pointers.current.delete(e.pointerId)) return
    if (gesture.current?.kind === 'draw') {
      // 움직이지 않은 탭은 마킹이 아니다
      if (strokes.current.at(-1)!.length < 2) dropStroke()
      else setDirty(true)
    }
    // 핀치 후 남은 한 손가락이 선을 긋지 않도록 모두 뗄 때까지 기다린다
    gesture.current = pointers.current.size ? { kind: 'done' } : null
    if (!pointers.current.size) setPanning(false)
  }

  return {
    canvasRef,
    areaRef,
    view,
    mode,
    setMode,
    dirty,
    panning,
    setImage,
    clear,
    zoomIn: () => zoomStep(1),
    zoomOut: () => zoomStep(-1),
    resetView: () => apply(1, 0, 0, true),
    canZoomIn: view.scale < MAX_SCALE,
    canZoomOut: view.scale > MIN_SCALE,
    areaHandlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp: onPointerEnd,
      onPointerCancel: onPointerEnd,
      // 휠 버튼을 눌렀을 때 브라우저의 자동 스크롤이 켜지지 않게 한다
      onMouseDown: (e: MouseEvent) => {
        if (e.button === 1) e.preventDefault()
      },
    },
  }
}
