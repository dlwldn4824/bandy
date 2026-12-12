import { useEffect, useState } from 'react'
import Sheet from '../components/Sheet.tsx'
import Button from '../components/Button.tsx'
import type { Membership } from '../auth/membership.ts'
import { MESSAGE_MAX, MESSAGE_MIN, type SharedShow } from './exchange.ts'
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
  pastShows,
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
  onSend: (message: string, sharedShow?: SharedShow) => Promise<boolean>
  onClose: () => void
  /** 우리 동아리의 지난 공연 — 누르면 「같이 한 공연」 칸이 채워집니다 */
  pastShows?: SharedShow[]
}) => {
  const [message, setMessage] = useState('')
  const [done, setDone] = useState(false)
  /*
    전에 같이 한 공연. 있으면 적어 보냅니다 — 받는 쪽은 동아리 이름과 한마디만
    보고 수락을 정하는데, 「그 공연 같이 했던 곳」 이면 고를 거리가 됩니다.
  */
  const [showTitle, setShowTitle] = useState('')
  const [showWhen, setShowWhen] = useState('')

  useEffect(() => {
    if (!open) return
    setDone(false)
  }, [open])

  const title = showTitle.trim()
  // 같이 한 공연을 적었으면 한마디는 비워도 됩니다. 그 공연이 한마디가 됩니다
  const tooShort = message.trim().length < MESSAGE_MIN && !title

  const send = async () => {
    const word =
      message.trim().length >= MESSAGE_MIN
        ? message.trim()
        : `「${title}」 공연을 함께 했습니다. 교류 동아리로 등록을 요청합니다.`
    const ok = await onSend(word, title ? { title, when: showWhen.trim() } : undefined)
    if (ok) setDone(true)
  }

  return (
    /*
      같이 한 공연을 적었으면 「신청」 이 아니라 「등록」 입니다. 이미 한 일을 적는
      것이라 「신청 보내기」 라고 하면 새로 무언가를 청하는 것처럼 읽힙니다. 상대
      동아리가 확인해야 올라가는 것은 같습니다.
    */
    <Sheet open={open} title={title ? '같이 한 공연 등록' : '교류 신청'} onClose={onClose}>
      {done ? (
        <>
          <p className="exs__who">
            {title ? `${toClubName}에 확인을 요청했습니다` : `${toClubName}에 신청을 보냈어요`}
            <span className="exs__when">
              상대 동아리 운영진이 수락하면 두 동아리 모두에 교류 동아리로 떠요. 답이 오기 전까지는 「우리의 연결」 에서 취소할 수 있어요.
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

          <span className="exs__label">전에 같이 한 공연 (있으면)</span>
          <div className="exs__show">
            <input
              className="exs__field"
              value={showTitle}
              onChange={(e) => setShowTitle(e.target.value.slice(0, 60))}
              placeholder="공연 이름"
            />
            <input
              className="exs__field exs__field--when"
              value={showWhen}
              onChange={(e) => setShowWhen(e.target.value.slice(0, 20))}
              placeholder="예) 2025.12"
            />
          </div>
          {pastShows && pastShows.length > 0 && (
            <div className="exs__from">
              {pastShows.slice(0, 6).map((s) => (
                <button
                  key={`${s.title}:${s.when}`}
                  type="button"
                  className={`exs-from${title === s.title ? ' exs-from--on' : ''}`}
                  onClick={() => {
                    setShowTitle(s.title)
                    setShowWhen(s.when)
                  }}
                >
                  {s.title}
                </button>
              ))}
            </div>
          )}

          <span className="exs__label">한마디</span>
          <textarea
            className="exs__input"
            value={message}
            onChange={(e) => setMessage(e.target.value.slice(0, MESSAGE_MAX))}
            rows={4}
            placeholder={
              title
                ? '덧붙일 말이 있으면 적어 주세요 (비워 두셔도 됩니다)'
                : '어떤 공연을 같이 하고 싶은지 한 줄로 적어 주세요'
            }
          />
          <p className="exs__count">
            {tooShort
              ? `${MESSAGE_MIN}자 이상`
              : message.trim().length >= MESSAGE_MIN
                ? `${message.trim().length}자`
                : '비워 두셔도 됩니다'}
          </p>

          {error && <p className="exs__bad">{error}</p>}

          <Button block disabled={tooShort || sending} onClick={() => void send()}>
            {sending ? '보내는 중…' : title ? '같이 한 공연 등록하기' : '신청 보내기'}
          </Button>
          <p className="exs__note">
            {title
              ? '상대 동아리 운영진이 확인하면 두 동아리의 교류 동아리 목록에 이 공연과 함께 표시됩니다.'
              : '수락하면 두 동아리의 교류 동아리 목록에 서로 표시됩니다. 거절해도 상대에게 누가 거절했는지는 알려 주지 않아요.'}
          </p>
        </>
      )}
    </Sheet>
  )
}

export default ExchangeSheet
