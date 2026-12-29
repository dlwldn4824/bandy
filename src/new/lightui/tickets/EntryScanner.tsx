import { useEffect, useRef, useState } from 'react'
import Button from '../components/Button.tsx'
import { useRemembered } from '../local/remember.ts'
import scanFrame from '../assets/scan-frame.svg'
import './EntryScanner.css'

/**
 * 입구에서 관객 티켓의 QR 을 읽습니다.
 *
 * 이 자리에는 네모 그림 한 장만 있었습니다. 「관객의 QR 을 사각형 안에
 * 맞춰 주세요」 라고 적혀 있는데 카메라는 켜지지 않았고, 운영진은 결국
 * 한 사람씩 이름으로 찾아 눌렀습니다.
 *
 * 카메라는 버튼을 눌러야 켭니다. 화면을 열자마자 권한을 물으면 왜 묻는지
 * 모른 채 거절하고, 한 번 거절하면 브라우저 설정까지 가야 풀립니다.
 *
 * 읽은 값이 무슨 뜻인지는 여기서 정하지 않습니다 (`onCode`). 이 컴포넌트는
 * 읽고, 같은 코드를 연달아 넘기지 않고, 결과를 보여 주기만 합니다.
 */

export interface ScanResult {
  /** ok 는 들여보냄, warn 은 이미 처리됨, bad 는 들여보내지 않음 */
  tone: 'ok' | 'warn' | 'bad'
  title: string
  body?: string
}

const BOX_ID = 'bandy-entry-scan'
/** 같은 QR 이 화면에 머무는 동안 초당 열 번씩 읽힙니다. 한 번만 넘깁니다 */
const SAME_CODE_MS = 4000
/** 읽은 결과에는 이름이 있습니다. 다음 사람이 보지 않게 잠깐만 띄웁니다 */
const RESULT_MS = 4000

/** 들여보냈으면 높은 소리 한 번, 아니면 낮은 소리 두 번 — 화면을 안 보고도 압니다 */
function beep(ctx: AudioContext | null, ok: boolean) {
  if (!ctx) return
  try {
    void ctx.resume()
    for (const at of ok ? [0] : [0, 0.2]) {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.frequency.value = ok ? 1320 : 330
      gain.gain.value = 0.25
      osc.connect(gain).connect(ctx.destination)
      osc.start(ctx.currentTime + at)
      osc.stop(ctx.currentTime + at + 0.13)
    }
  } catch {
    /* 소리가 안 나도 입장 처리는 됩니다 */
  }
}

type Stoppable = { stop: () => Promise<void>; clear: () => void }

const EntryScanner = ({
  hint,
  onCode,
}: {
  hint: string
  onCode: (code: string) => ScanResult
}) => {
  const [on, setOn] = useState(false)
  const [starting, setStarting] = useState(false)
  const [error, setError] = useState('')
  const [last, setLast] = useState<ScanResult | null>(null)
  // 세워 둔 아이패드는 관객 쪽을 보는 전면 카메라로 읽습니다. 고른 쪽을 기억합니다
  const [front, setFront] = useRemembered('entry.frontCamera', false)
  const seen = useRef({ code: '', at: 0 })
  // 소리는 사람이 누른 자리에서 만들어 둬야 납니다 (아이폰 · 아이패드)
  const audio = useRef<AudioContext | null>(null)
  // 카메라를 바꿀 때, 앞의 것이 다 꺼진 뒤에 켭니다 — 겹치면 새 영상이 같이 지워집니다
  const stopping = useRef<Promise<void>>(Promise.resolve())
  // 줄 목록이 바뀔 때마다 카메라를 껐다 켜지 않으려고 ref 로 듭니다
  const handler = useRef(onCode)
  handler.current = onCode

  useEffect(() => {
    if (!on) return
    let dead = false
    let scanner: Stoppable | null = null
    setStarting(true)
    setError('')

    const stop = (s: Stoppable) =>
      s
        .stop()
        .then(() => s.clear())
        .catch(() => {
          /* 이미 멈췄으면 할 일이 없습니다 */
        })

    void import('html5-qrcode')
      .then(async ({ Html5Qrcode }) => {
        await stopping.current
        if (dead) return
        const made = new Html5Qrcode(BOX_ID, { verbose: false })
        await made.start(
          { facingMode: front ? 'user' : 'environment' },
          { fps: 10, qrbox: { width: 220, height: 220 } },
          (text) => {
            const code = text.trim()
            const now = Date.now()
            // 계속 대고 있는 동안은 같은 한 번입니다 — 「입장」 뒤에 「이미 입장」 이 울리지 않게
            const same = code === seen.current.code && now - seen.current.at < SAME_CODE_MS
            seen.current = { code, at: now }
            if (same) return
            const result = handler.current(code)
            beep(audio.current, result.tone === 'ok')
            setLast(result)
          },
          () => {
            /* 한 장면에서 못 읽은 것 — 초당 열 번 옵니다. 알릴 일이 아닙니다 */
          },
        )
        if (dead) {
          stopping.current = stop(made)
          return
        }
        scanner = made
        setStarting(false)
      })
      .catch((e: unknown) => {
        if (dead) return
        const name = e instanceof Error ? e.name : ''
        const text = String(e)
        setError(
          name === 'NotAllowedError' || /NotAllowed|Permission/i.test(text)
            ? '카메라가 막혀 있습니다. 주소창의 자물쇠에서 카메라를 허용하면 켜집니다. 그 전에는 아래 「이름으로 찾기」로 입장 처리할 수 있습니다.'
            : name === 'NotFoundError' || /NotFound|no camera/i.test(text)
              ? '이 기기에서 카메라를 찾지 못했습니다. 아래 「이름으로 찾기」로 입장 처리할 수 있습니다.'
              : '카메라를 켜지 못했습니다. 아래 「이름으로 찾기」로 입장 처리할 수 있습니다.',
        )
        setStarting(false)
        setOn(false)
      })

    return () => {
      dead = true
      if (scanner) stopping.current = stop(scanner)
    }
  }, [on, front])

  useEffect(() => {
    if (!last) return
    const id = window.setTimeout(() => setLast(null), RESULT_MS)
    return () => window.clearTimeout(id)
  }, [last])

  return (
    <div className="scan">
      <div className="scan__view">
        {/* html5-qrcode 가 이 안에 영상을 넣습니다 */}
        <div id={BOX_ID} className={front ? 'scan__video scan__video--front' : 'scan__video'} />
        {!on && <img className="scan__frame" src={scanFrame} alt="" />}
      </div>

      {last && on ? (
        <div className={`scan__result scan__result--${last.tone}`} role="status">
          <span className="scan__result-title">{last.title}</span>
          {last.body && <span className="scan__result-body">{last.body}</span>}
        </div>
      ) : (
        <p className="scan__hint">{on ? (starting ? '카메라를 켜는 중…' : hint) : error || hint}</p>
      )}

      <div className="scan__acts" data-coach="scan">
        {on && (
          <Button variant="ghost" size="sm" disabled={starting} onClick={() => setFront(!front)}>
            {front ? '후면 카메라로 전환' : '전면 카메라로 전환'}
          </Button>
        )}
        <Button
          variant={on ? 'ghost' : 'primary'}
          size="sm"
          onClick={() => {
            if (!on && !audio.current && typeof AudioContext !== 'undefined') {
              audio.current = new AudioContext()
            }
            setLast(null)
            setOn(!on)
          }}
        >
          {on ? '카메라 끄기' : 'QR 스캔 시작'}
        </Button>
      </div>
    </div>
  )
}

export default EntryScanner
