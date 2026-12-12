import type { ReactNode } from 'react'
import Button from './Button.tsx'
import Cable from './Cable.tsx'
import { DEMO } from '../demo.ts'
import { connected as c } from '../../mocks/bandyLight.ts'
import '../screens/C4Connected.css'

/**
 * C4 「연결되었어요」 — 화면이 아니라 결과입니다.
 *
 * 제안을 수락한 순간(S6 상세 · L2-b 목록) 그 화면 위에 전체로 덮이고,
 * `/ui/connections/new` 로 직접 들어오면 한 장짜리 화면으로도 열립니다.
 * `overlay` 는 그 차이(덮을 것인가, 자리에 깔 것인가)만 가릅니다.
 *
 * 적어 둔 값(「멜로딕과 렉사가」, 멜 × 렉)은 데모에서만 기본값이 됩니다.
 * 전에는 넘겨받은 것이 없으면 언제나 그 값을 그렸고, 그래서 실제 동아리
 * 화면에 렉사가 떴습니다. 데모 밖에서는 넘겨받은 것만 그립니다.
 */

interface ConnectedResultProps {
  overlay?: boolean
  /** 위쪽 딱지. 데모에서는 「새로운 연결」 */
  badge?: string
  /** 아바타 둘. 글자나 로고이고, 수락한 상대에 맞춰 바뀝니다 */
  pair?: [ReactNode, ReactNode]
  headline?: [string, string]
  /** 머리말 아래 설명. 실제로 일어나는 일만 적습니다 */
  lines?: string[]
  /** 첫 버튼의 글자. 데모에서는 「우리 사이 기록 보기」 */
  primaryLabel?: string
  onSeeRecord: () => void
  /** 두 번째 버튼 — 목록 위에서는 「닫기」 */
  secondaryLabel?: string
  onSecondary: () => void
}

/**
 * 데모 밖의 설명.
 *
 * 적어 둔 두 줄(「공연이 서로에게 먼저 보입니다」 「선이 굵어져요」)은 아직
 * 만들어지지 않은 동작입니다. 지금 수락으로 실제 바뀌는 것은 두 동아리
 * 페이지의 교류 동아리 목록뿐이라 그것만 말합니다.
 */
const REAL_LINES = ['두 동아리 페이지의 교류 동아리에', '서로 표시됩니다.']

const ConnectedResult = ({
  overlay,
  badge,
  pair,
  headline,
  lines,
  primaryLabel,
  onSeeRecord,
  secondaryLabel = '닫기',
  onSecondary,
}: ConnectedResultProps) => {
  const head = headline ?? (DEMO ? c.headline : ['두 동아리가', '연결되었어요'])
  const faces = pair ?? (DEMO ? (c.pair as [string, string]) : null)
  const body = lines ?? (DEMO ? c.lines : REAL_LINES)
  const tag = badge ?? (DEMO ? c.badge : '')

  return (
    <div className={overlay ? 'c4-overlay' : 'c4-screen'} role={overlay ? 'dialog' : undefined} aria-modal={overlay}>
      <div className="c4">
        {tag && <span className="c4__badge">{tag}</span>}
        <Cable state="signal" width={312} onDark className="c4__cable" />
        <h1 className="c4__headline">
          {head[0]}
          <br />
          {head[1]}
        </h1>
        <p className="c4__lines">
          {body.map((line, i) => (
            <span key={line}>
              {i > 0 && <br />}
              {line}
            </span>
          ))}
        </p>
        {faces && (
          <div className="c4__pair">
            <span className="c4__avatar">{faces[0]}</span>
            <span className="c4__x">×</span>
            <span className="c4__avatar">{faces[1]}</span>
          </div>
        )}
      </div>

      <div className="lui-bottombar lui-bottombar--stack">
        {/* 규칙 1 — 기본 버튼 하나. Figma 가 평평하게 그렸습니다 */}
        <Button flat onClick={onSeeRecord}>
          {primaryLabel ?? '우리 사이 기록 보기'}
        </Button>
        <Button variant="ghost" onClick={onSecondary}>
          {secondaryLabel}
        </Button>
      </div>
    </div>
  )
}

export default ConnectedResult
