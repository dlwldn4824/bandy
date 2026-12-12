import { useEffect, useState } from 'react'
import SectionHeader from '../components/SectionHeader.tsx'
import { extrasFailMessage, loadEncoreState, voteEncore, type EncoreState } from './extras.ts'
import './EncoreVote.css'

/**
 * 티켓의 앵콜 곡 투표.
 *
 * 운영진이 투표를 열어 둔 공연에서, 입장 확인이 끝난 티켓에만 표시됩니다.
 * 예매 하나에 한 표이고, 열려 있는 동안은 바꿀 수 있습니다. 집계는 표를 던진
 * 뒤에 보입니다.
 *
 * 입장했는지와 투표가 열렸는지는 서버가 답합니다. 티켓 화면은 QR 을 찍힌 뒤에도
 * 스스로 새로 읽지 않습니다.
 */
const EncoreVote = ({ showId, name, phone }: { showId: string; name: string; phone: string }) => {
  const [state, setState] = useState<EncoreState | null>(null)
  const [sending, setSending] = useState('')
  const [failed, setFailed] = useState('')

  useEffect(() => {
    if (!showId || !name || !phone) return
    let alive = true
    const read = () => {
      void loadEncoreState({ eventId: showId, name, phone })
        .then((next) => {
          if (alive) setState(next)
        })
        .catch(() => {
          /* 못 읽었으면 보이던 그대로 둡니다 */
        })
    }
    read()
    // 투표는 공연 중에 열립니다. 화면을 다시 볼 때마다 한 번 묻습니다 —
    // 계속 물으면 관객 수만큼 서버를 두드립니다
    const onShow = () => {
      if (document.visibilityState === 'visible') read()
    }
    document.addEventListener('visibilitychange', onShow)
    return () => {
      alive = false
      document.removeEventListener('visibilitychange', onShow)
    }
  }, [showId, name, phone])

  // 닫혀 있거나 입장 전이면 자리를 두지 않습니다
  if (!state || !state.encore.on || !state.entered) return null

  const pick = (song: string) => {
    if (sending || song === state.vote) return
    setFailed('')
    setSending(song)
    void voteEncore({ eventId: showId, name, phone }, song)
      .then(setState)
      .catch((err) => setFailed(extrasFailMessage(err)))
      .finally(() => setSending(''))
  }

  const total = state.tally?.total ?? 0
  const countOf = (song: string) => state.tally?.rows.find((row) => row.song === song)?.count ?? 0

  return (
    <>
      <div className="d4__gap-26" />
      <SectionHeader title="앵콜 곡 투표" aside={state.vote ? `${total}표` : '한 곡 선택'} />
      <div className="lui-card encore">
        {state.encore.songs.map((song) => {
          const mine = song === state.vote
          const share = state.vote && total > 0 ? Math.round((countOf(song) / total) * 100) : 0
          return (
            <button
              key={song}
              type="button"
              className={`encore__song${mine ? ' encore__song--mine' : ''}`}
              aria-pressed={mine}
              disabled={sending !== ''}
              onClick={() => pick(song)}
            >
              {state.vote && <span className="encore__fill" style={{ width: `${share}%` }} />}
              <span className="encore__name">{song}</span>
              {state.vote ? (
                <span className="encore__count">{mine ? `내 선택 · ${share}%` : `${share}%`}</span>
              ) : (
                <span className="encore__count">{sending === song ? '보내는 중' : '선택'}</span>
              )}
            </button>
          )
        })}
        <p className="encore__hint">
          {state.vote
            ? '투표가 열려 있는 동안 다른 곡을 누르시면 선택이 바뀝니다.'
            : '듣고 싶은 앵콜 곡을 한 곡 눌러 주세요.'}
        </p>
        {failed && <p className="encore__failed">{failed}</p>}
      </div>
    </>
  )
}

export default EncoreVote
