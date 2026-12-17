import { useEffect, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import Phone from '../components/Phone.tsx'
import TopBar from '../components/TopBar.tsx'
import Button from '../components/Button.tsx'
import { P } from '../paths.ts'
import {
  cardErrorText,
  exchangeWith,
  myIdentity,
  readCard,
  useMyCard,
  type ProfileCard,
} from '../people/cards.ts'
import './P7Card.css'

/**
 * P8 받은 명함 — `/ui/card/:code` 로 들어오는 자리.
 *
 * QR 을 찍었든, 휴대폰을 맞댔든(P5), 링크를 받았든 여기로 옵니다. 서버가
 * 코드 하나로 돌게 만들어 두었으니 길을 여럿 만들 까닭이 없습니다.
 *
 * **보기와 교환은 다릅니다.** 코드만 알면 상대 카드를 볼 수 있지만, 기록은
 * 「교환하기」 를 눌러야 남습니다. 그래야 QR 을 지나가다 찍은 것과 서로
 * 인사한 것이 구별됩니다. 내 명함이 없으면 교환이 안 됩니다 — 한쪽만
 * 가져가는 교환은 교환이 아닙니다 (서버도 `card_required` 로 막습니다).
 */
const P8Met = () => {
  const navigate = useNavigate()
  const { code = '' } = useParams()
  const [params] = useSearchParams()
  const showId = params.get('show') ?? ''
  const { card: mine, state: mineState } = useMyCard()

  const [card, setCard] = useState<ProfileCard | null>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading')
  const [failed, setFailed] = useState<string | null>(null)
  const [done, setDone] = useState<'new' | 'again' | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let alive = true
    const run = async () => {
      const result = await readCard(code)
      if (!alive) return
      if (result.ok) {
        setCard(result.card)
        setState('ready')
      } else {
        setFailed(cardErrorText(result.reason))
        setState('failed')
      }
    }
    void run()
    return () => {
      alive = false
    }
  }, [code])

  // 남의 카드에는 전화번호 id 가 오지 않습니다 — 공유 코드로 같은 카드인지 봅니다
  const isMine = Boolean(mine && card && mine.shareCode && mine.shareCode === card.shareCode)
  const back = showId ? P.livePeople(showId) : P.card

  const swap = async () => {
    setBusy(true)
    setFailed(null)
    const result = await exchangeWith(code, showId)
    setBusy(false)
    if (result.ok) {
      setCard(result.card)
      setDone(result.again ? 'again' : 'new')
    } else {
      setFailed(cardErrorText(result.reason))
    }
  }

  return (
    <Phone>
      <TopBar back={back} title="받은 명함" right={<span className="lui-topbar__side" />} />
      <div className="lui-body">
        <div className="p7">
          <div className="p7__gap-14" />

          {state === 'loading' && (
            <div className="lui-card p7-empty">
              <p className="p7-empty__body">명함을 받아오는 중…</p>
            </div>
          )}

          {state === 'failed' && (
            <div className="lui-card p7-empty">
              <p className="p7-empty__title">이 명함을 열 수 없습니다</p>
              <p className="p7-empty__body">{failed}</p>
              <Button variant="ghost" onClick={() => navigate(back)}>
                돌아가기
              </Button>
            </div>
          )}

          {card && (
            <>
              <div className="lui-card p7-card">
                <div className="p7-card__head">
                  <span className="p7-card__avatar">
                    {(card.nickname || card.ownerName).slice(0, 1)}
                  </span>
                  <span className="p7-card__who">
                    <span className="p7-card__name">{card.nickname || card.ownerName}</span>
                    <span className="p7-card__sub">
                      {[card.clubName, card.university].filter(Boolean).join(' · ') || '동아리 없음'}
                    </span>
                  </span>
                </div>
                {card.bio && <p className="p7-card__bio">{card.bio}</p>}
                {card.interests.length > 0 && (
                  <span className="p7-card__tags">
                    {card.interests.map((tag) => (
                      <span key={tag} className="p7-tag">
                        {tag}
                      </span>
                    ))}
                  </span>
                )}

                {/* 연락처는 상대가 열어 둔 것만 옵니다 — 서버가 지워서 보냅니다 */}
                {(card.instagram || card.phone) && (
                  <div className="p7-met__contact">
                    {card.instagram && (
                      <a
                        className="p7-met__link"
                        href={`https://instagram.com/${card.instagram.replace(/^@/, '')}`}
                        target="_blank"
                        rel="noreferrer noopener"
                      >
                        @{card.instagram.replace(/^@/, '')}
                      </a>
                    )}
                    {card.phone && <a className="p7-met__link" href={`tel:${card.phone}`}>{card.phone}</a>}
                  </div>
                )}
              </div>

              <div className="p7__gap-14" />

              {done ? (
                <>
                  <p className="p7__notice">
                    {done === 'again'
                      ? '이미 주고받은 사람입니다.'
                      : '주고받았습니다. 내 명함에 이 사람이 남았습니다.'}
                  </p>
                  <div className="p7__gap-14" />
                  <div className="p7__pair">
                    <Button variant="ghost" onClick={() => navigate(P.card)}>
                      내 명함 보기
                    </Button>
                    {showId && (
                      <Button onClick={() => navigate(P.livePeople(showId))}>
                        공연으로 돌아가기
                      </Button>
                    )}
                  </div>
                </>
              ) : isMine ? (
                <p className="p7__notice">내 명함입니다. 상대에게 이 화면을 보여 주세요.</p>
              ) : !myIdentity() ? (
                <div className="lui-card p7-empty">
                  <p className="p7-empty__title">먼저 가입해 주세요</p>
                  <p className="p7-empty__body">
                    주고받으려면 내 명함이 있어야 합니다.
                  </p>
                  <Button onClick={() => navigate(P.join)}>가입하기</Button>
                </div>
              ) : mineState === 'none' ? (
                <div className="lui-card p7-empty">
                  <p className="p7-empty__title">내 명함을 먼저 만들어 주세요</p>
                  <p className="p7-empty__body">이름과 한 줄 소개면 됩니다. 1분이면 끝납니다.</p>
                  <Button onClick={() => navigate(P.card + (showId ? `?show=${showId}` : ''))}>
                    명함 만들기
                  </Button>
                </div>
              ) : (
                <Button block disabled={busy} onClick={swap}>
                  {busy ? '주고받는 중…' : '명함 주고받기'}
                </Button>
              )}

              {failed && !done && <p className="p7__failed">{failed}</p>}
            </>
          )}

          <div className="p7__gap-26" />
        </div>
      </div>
    </Phone>
  )
}

export default P8Met
