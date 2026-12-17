import { useEffect, useRef, useState } from 'react'
import Button from '../components/Button.tsx'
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
  const seen = useRef({ code: '', at: 0 })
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
        const made = new Html5Qrcode(BOX_ID, { verbose: false })
        await made.start(
          { facingMode: 'environment' },
          { fps: 10, qrbox: { width: 220, height: 220 } },
          (text) => {
            const code = text.trim()
            const now = Date.now()
            if (code === seen.current.code && now - seen.current.at < SAME_CODE_MS) return
            seen.current = { code, at: now }
            setLast(handler.current(code))
          },
          () => {
            /* 한 장면에서 못 읽은 것 — 초당 열 번 옵니다. 알릴 일이 아닙니다 */
          },
        )
        if (dead) {
          void stop(made)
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
      if (scanner) void stop(scanner)
    }
  }, [on])

  return (
    <div className="scan">
      <div className="scan__view">
        {/* html5-qrcode 가 이 안에 영상을 넣습니다 */}
        <div id={BOX_ID} className="scan__video" />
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

      <Button
        variant={on ? 'ghost' : 'primary'}
        size="sm"
        onClick={() => {
          setLast(null)
          setOn(!on)
        }}
      >
        {on ? '카메라 끄기' : 'QR 스캔 시작'}
      </Button>
    </div>
  )
}

export default EntryScanner
