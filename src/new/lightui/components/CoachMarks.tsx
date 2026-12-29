import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import './CoachMarks.css'

export interface CoachStep {
  /** 밝힐 자리 — 화면의 `data-coach="이름"` */
  target: string
  title: string
  body: string
}

/**
 * 코치마크 — 화면을 덮고 한 군데만 밝혀 「여기서 이것을 합니다」 를 알려 줍니다.
 *
 * 운영진을 정하는 자리가 「운영 > 부원」 안에 있고, QR 을 찍는 자리는 공연 당일에야
 * 눈에 띄어서 처음 동아리를 만든 사람이 찾지 못했습니다. 글로 된 도움말은 아무도
 * 열지 않으므로, 그 버튼 위에 직접 적습니다.
 *
 * 이 사람 화면에 없는 자리(운영진이 아니면 안 나오는 버튼 등)는 건너뜁니다.
 */
const CoachMarks = ({ steps, onDone }: { steps: CoachStep[]; onDone: () => void }) => {
  const [i, setI] = useState(0)
  const [box, setBox] = useState<DOMRect | null>(null)
  const nextRef = useRef<HTMLButtonElement>(null)
  const step = steps[i]
  const last = i + 1 >= steps.length

  useLayoutEffect(() => {
    if (!step) return
    const el = document.querySelector<HTMLElement>(`[data-coach="${step.target}"]`)
    if (!el) {
      if (last) onDone()
      else setI(i + 1)
      return
    }
    const measure = () => setBox(el.getBoundingClientRect())
    el.scrollIntoView({ block: 'center' })
    measure()
    // 안쪽 스크롤 칸이 움직여도 밝힌 자리가 따라가게 — capture 로 받습니다
    window.addEventListener('resize', measure)
    window.addEventListener('scroll', measure, true)
    return () => {
      window.removeEventListener('resize', measure)
      window.removeEventListener('scroll', measure, true)
    }
  }, [i, step, last, onDone])

  useEffect(() => {
    nextRef.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onDone()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [i, box, onDone])

  if (!step || !box) return null

  const pad = 6
  // 밝힌 자리가 화면 위쪽이면 말풍선을 아래에, 아래쪽이면 위에 둡니다
  const below = box.top + box.height / 2 < window.innerHeight / 2
  const width = Math.min(300, window.innerWidth - 32)
  const left = Math.max(16, Math.min(box.left, window.innerWidth - width - 16))

  // 시트처럼 화면 틀(.lui) 안에 그립니다 — 밖으로 빼면 색 변수와 버튼 초기화가 안 닿습니다
  return (
    <div className="coach" role="dialog" aria-modal="true" aria-label="화면 안내">
      <div
        className="coach__hole"
        style={{ top: box.top - pad, left: box.left - pad, width: box.width + pad * 2, height: box.height + pad * 2 }}
      />
      <div
        className="coach__tip"
        style={{
          left,
          width,
          ...(below ? { top: box.bottom + pad + 10 } : { bottom: window.innerHeight - box.top + pad + 10 }),
        }}
      >
        <p className="coach__title">{step.title}</p>
        <p className="coach__body">{step.body}</p>
        <div className="coach__acts">
          {!last && (
            <button type="button" className="coach__skip" onClick={onDone}>
              건너뛰기
            </button>
          )}
          <span className="coach__count">
            {i + 1} / {steps.length}
          </span>
          <button
            ref={nextRef}
            type="button"
            className="coach__next"
            onClick={() => (last ? onDone() : setI(i + 1))}
          >
            {last ? '확인' : '다음'}
          </button>
        </div>
      </div>
    </div>
  )
}

export default CoachMarks
