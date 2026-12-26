import { useCallback, useEffect, useState } from 'react'
import { loadEncoreTally, turnoutRate, type Encore, type EncoreTally, type Turnout } from './extras.ts'
import './EncoreBoard.css'

/**
 * 운영 탭에 두는 오늘 공연의 앵콜 투표 현황.
 *
 * 집계는 공연 → 단계 → 「굿즈 · 음료 · 앵콜 투표」 로 세 번 들어가야 보였습니다.
 * 공연 중에 제일 자주 볼 숫자라 운영 탭 맨 위에 둡니다. 켜고 끄기 · 결과
 * 공개는 그 화면에서 그대로 합니다(`onOpen`).
 *
 * 몇 초마다 받아 오지 않습니다 — 집계 한 번이 그 공연의 예매를 전부 읽습니다.
 * 누르거나 화면으로 돌아오면 다시 받습니다.
 */
const TOP = 5

type Board = EncoreTally & { turnout: Turnout | null; encore: Encore }

const EncoreBoard = ({ showId, onOpen }: { showId: string; onOpen: () => void }) => {
  const [board, setBoard] = useState<Board | null>(null)
  const [busy, setBusy] = useState(false)

  const read = useCallback(() => {
    setBusy(true)
    void loadEncoreTally(showId)
      .then(setBoard)
      // 못 받았으면 앞의 숫자를 그대로 둡니다 — 공연장은 자주 끊깁니다
      .catch(() => {})
      .finally(() => setBusy(false))
  }, [showId])

  useEffect(() => {
    read()
    const back = () => {
      if (document.visibilityState === 'visible') read()
    }
    document.addEventListener('visibilitychange', back)
    return () => document.removeEventListener('visibilitychange', back)
  }, [read])

  // 셋리스트가 없으면 투표할 곡도 없습니다 — 빈 칸을 세우지 않습니다
  if (!board || board.encore.all.length === 0) return null

  const rows = [...board.rows].sort((a, b) => b.count - a.count).slice(0, TOP)
  const top = Math.max(1, ...rows.map((row) => row.count))
  const state = board.encore.revealed ? '결과 공개됨' : board.encore.on ? '받는 중' : '꺼짐'

  return (
    <div className="lui-card enb">
      <div className="enb__head">
        <b>앵콜 투표 · {state}</b>
        <button type="button" className="enb__refresh" onClick={read} disabled={busy}>
          {busy ? '받는 중…' : '새로고침'}
        </button>
      </div>
      <p className="enb__sum">
        {board.total}표{board.turnout ? ` · 투표율 ${turnoutRate(board.turnout)}%` : ''}
        {board.turnout ? ` (입장 ${board.turnout.entered}건)` : ''}
      </p>
      {board.total > 0 &&
        rows.map((row) => (
          <div key={row.song} className="enb__row">
            <span className="enb__song">{row.song}</span>
            <span className="enb__track">
              <span className="enb__fill" style={{ width: `${(row.count / top) * 100}%` }} />
            </span>
            <span className="enb__count">{row.count}표</span>
          </div>
        ))}
      <button type="button" className="enb__open" onClick={onOpen}>
        {board.rows.length > TOP ? '전체 곡 보기 · 투표 설정 · 결과 공개' : '투표 설정 · 결과 공개'}
      </button>
    </div>
  )
}

export default EncoreBoard
