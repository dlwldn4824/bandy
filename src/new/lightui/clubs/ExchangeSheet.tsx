import { useEffect, useState } from 'react'
import Sheet from '../components/Sheet.tsx'
import Button from '../components/Button.tsx'
import type { Membership } from '../auth/membership.ts'
import { MESSAGE_MAX, MESSAGE_MIN } from './exchange.ts'
import './ExchangeSheet.css'

/**
 * 교류 신청 시트 — 「어느 동아리가 어느 동아리에게」.
 *
 * 교류는 사람이 아니라 동아리끼리 맺습니다. 한 사람이 두 동아리의
 * 운영진일 수 있어서, 보내는 동아리를 화면 맨 위에 못 박아 둡니다. 둘
 * 이상 운영하는 사람에게는 고르는 자리도 같이 둡니다 — 적어 보낸 뒤에
 * 「어느 쪽으로 보냈지?」 를 묻게 두지 않습니다.
 *
 * 한마디를 받습니다. 받는 쪽에 뜨는 것은 동아리 이름과 이 한 줄뿐이라,
 * 이게 없으면 받은 운영진이 수락할지 거절할지 고를 거리가 없습니다.
 */
const ExchangeSheet = ({
  open,
  from,
  alsoManages,
  onSwitchFrom,
  toClubName,
  sending,
  error,
  onSend,
  onClose,
}: {
  open: boolean
  /** 보내는 동아리 — 지금 보고 있는 내 동아리 */
  from: Membership
  /** 내가 운영하는 다른 동아리들 — 있으면 고를 수 있습니다 */
  alsoManages: Membership[]
  onSwitchFrom: (clubId: string) => void
  toClubName: string
  sending: boolean
  error: string | null
  /** 보냈으면 true — 시트를 닫습니다 */
  onSend: (message: string) => Promise<boolean>
  onClose: () => void
}) => {
  const [message, setMessage] = useState('')
  const [done, setDone] = useState(false)

  useEffect(() => {
    if (!open) return
    setDone(false)
  }, [open])

  const tooShort = message.trim().length < MESSAGE_MIN

  const send = async () => {
    const ok = await onSend(message.trim())
    if (ok) setDone(true)
  }

  return (
    <Sheet open={open} title="교류 신청" onClose={onClose}>
      {done ? (
        <>
          <p className="exs__who">
            {toClubName}에 신청을 보냈어요
            <span className="exs__when">
              상대 동아리 운영진이 받은 신청함에서 보고 수락하면 두 동아리 모두에 교류 동아리로
              뜹니다. 답이 오기 전까지는 「우리의 연결」 에서 물릴 수 있어요.
            </span>
          </p>
          <Button block onClick={onClose}>
            닫기
          </Button>
        </>
      ) : (
        <>
          <p className="exs__who">
            {from.clubName} → {toClubName}
            <span className="exs__when">보내는 동아리 이름으로 전해집니다</span>
          </p>

          {alsoManages.length > 0 && (
            <div className="exs__from">
              {[from, ...alsoManages].map((m) => (
                <button
                  key={m.clubId}
                  type="button"
                  className={`exs-from${m.clubId === from.clubId ? ' exs-from--on' : ''}`}
                  aria-pressed={m.clubId === from.clubId}
                  onClick={() => onSwitchFrom(m.clubId)}
                >
                  {m.clubName}
                </button>
              ))}
            </div>
          )}

          <textarea
            className="exs__input"
            value={message}
            onChange={(e) => setMessage(e.target.value.slice(0, MESSAGE_MAX))}
            rows={4}
            placeholder="어떤 공연을 같이 하고 싶은지 한 줄로 적어 주세요"
          />
          <p className="exs__count">
            {tooShort ? `${MESSAGE_MIN}자 이상` : `${message.trim().length}자`}
          </p>

          {error && <p className="exs__bad">{error}</p>}

          <Button block disabled={tooShort || sending} onClick={() => void send()}>
            {sending ? '보내는 중…' : '신청 보내기'}
          </Button>
          <p className="exs__note">
            수락하면 두 동아리의 교류 동아리 목록에 서로 뜹니다. 거절해도 상대에게 누가
            거절했는지는 알려 주지 않아요.
          </p>
        </>
      )}
    </Sheet>
  )
}

export default ExchangeSheet
