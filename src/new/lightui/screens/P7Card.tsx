import { useEffect, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import Phone from '../components/Phone.tsx'
import TopBar from '../components/TopBar.tsx'
import SectionHeader from '../components/SectionHeader.tsx'
import Button from '../components/Button.tsx'
import Sheet from '../components/Sheet.tsx'
import Toggle from '../components/Toggle.tsx'
import ListRow from '../components/ListRow.tsx'
import { P } from '../paths.ts'
import { copyLink } from '../share/share.ts'
import { getSession } from '../auth/kakao.ts'
import { useMembership } from '../auth/membership.ts'
import {
  cardErrorText,
  cardLink,
  codeFromText,
  needsPhone,
  rememberPhone,
  useMyCard,
  useMyExchanges,
} from '../people/cards.ts'
import './P7Card.css'
import { formatPhone } from '../phone.ts'

/**
 * P7 내 명함 — 공연장에서 처음 만난 사람과 주고받는 자리.
 *
 * 서버에는 이 기능이 통째로 있었는데 부르는 화면이 없었습니다
 * (`people/cards.ts` 머리말). 그래서 P5 에서 휴대폰을 맞대도 아무 데도
 * 남지 않았고, P4 의 「오늘 남긴 연결」 은 적어 둔 숫자였습니다.
 *
 * 주고받는 길은 하나입니다 — **공유 코드**. 그 코드가 든 주소를 QR 로
 * 보여 주든, NFC 태그에 싣든, 링크로 보내든 받는 쪽은 같은 화면(P8)으로
 * 옵니다. 서버가 그렇게 생겼습니다.
 *
 * 연락처는 **열어 둔 것만** 상대에게 갑니다. 번호는 기본이 닫힘입니다 —
 * 처음 만난 사람에게 번호가 기본으로 열려 있으면 안 됩니다.
 */

/** 관심사는 쉼표로 적고 여덟 개까지 — 서버도 여덟에서 자릅니다 */
function parseInterests(text: string): string[] {
  return text
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 8)
}

const P7Card = () => {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  /** 어느 공연에서 만났는지 — 교환 기록에 같이 남습니다 */
  const showId = params.get('show') ?? ''
  const { card, state, save } = useMyCard()
  const { exchanges } = useMyExchanges()
  const { membership } = useMembership()
  const me = getSession()

  const [phone, setPhone] = useState('')
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState({
    nickname: '',
    bio: '',
    interests: '',
    instagram: '',
    shareInstagram: true,
    sharePhone: false,
  })
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  // 있는 카드를 열면 적어 둔 것이 칸에 들어 있어야 합니다 — 빈 칸으로 열면
  // 한 줄만 고치려다 나머지를 다 지웁니다
  useEffect(() => {
    if (!card) return
    setDraft({
      nickname: card.nickname,
      bio: card.bio,
      interests: card.interests.join(', '),
      instagram: card.instagram,
      shareInstagram: card.shareInstagram,
      sharePhone: card.sharePhone,
    })
  }, [card])

  const back = showId ? P.livePeople(showId) : P.me

  if (!me) {
    return (
      <Phone>
        <TopBar back={P.home} title="내 명함" right={<span className="lui-topbar__side" />} />
        <div className="lui-body">
          <div className="p7">
            <div className="lui-card p7-empty">
              <p className="p7-empty__title">먼저 가입해 주세요</p>
              <p className="p7-empty__body">
                명함은 이름과 연락처로 만듭니다. 가입하면 바로 만들 수 있습니다.
              </p>
              <Button onClick={() => navigate(P.join)}>가입하기</Button>
            </div>
          </div>
        </div>
      </Phone>
    )
  }

  // 번호가 없으면 카드를 만들 수 없습니다 (카드 id 가 번호입니다)
  if (needsPhone()) {
    const digits = phone.replace(/\D/g, '')
    return (
      <Phone>
        <TopBar back={back} title="내 명함" right={<span className="lui-topbar__side" />} />
        <div className="lui-body">
          <div className="p7">
            <div className="lui-card p7-empty">
              <p className="p7-empty__title">휴대폰 번호가 필요합니다</p>
              <p className="p7-empty__body">
                명함은 번호 하나에 하나씩 만듭니다. 번호는 아래에서 열어 둘 때만 상대에게 보입니다.
              </p>
              <input
                className="lui-input"
                type="tel"
                inputMode="numeric"
                placeholder="010-0000-0000"
                maxLength={13}
                value={phone}
                onChange={(e) => setPhone(formatPhone(e.target.value))}
              />
              <Button
                disabled={digits.length < 10}
                onClick={() => {
                  rememberPhone(digits)
                  // 적힌 번호로 다시 읽어야 합니다
                  navigate(0)
                }}
              >
                적기
              </Button>
            </div>
          </div>
        </div>
      </Phone>
    )
  }

  const saveCard = async () => {
    setBusy(true)
    setFailed(null)
    const result = await save({
      nickname: draft.nickname.trim(),
      bio: draft.bio.trim(),
      interests: parseInterests(draft.interests),
      instagram: draft.instagram.trim(),
      shareInstagram: draft.shareInstagram,
      sharePhone: draft.sharePhone,
      clubId: membership?.clubId ?? '',
    })
    setBusy(false)
    if (result.ok) setEditing(false)
    else setFailed(cardErrorText(result.reason))
  }

  const link = card ? cardLink(card.shareCode) : ''

  return (
    <Phone>
      <TopBar back={back} title="내 명함" right={<span className="lui-topbar__side" />} />
      <div className="lui-body">
        <div className="p7">
          <div className="p7__gap-14" />

          {state === 'loading' && (
            <div className="lui-card p7-empty">
              <p className="p7-empty__body">명함을 받아오는 중…</p>
            </div>
          )}

          {(state === 'offline' || state === 'failed') && (
            <div className="lui-card p7-empty">
              <p className="p7-empty__title">지금은 서버에 연결이 안 됩니다</p>
              <p className="p7-empty__body">
                명함은 그대로 있습니다. 잠시 뒤에 다시 들어와 주세요.
              </p>
            </div>
          )}

          {state === 'none' && (
            <div className="lui-card p7-empty">
              <p className="p7-empty__title">아직 명함이 없습니다</p>
              <p className="p7-empty__body">
                이름과 한 줄 소개만 있으면 됩니다. 만들면 코드가 하나 생기고, 그 코드로 서로
                주고받습니다.
              </p>
              <Button onClick={() => setEditing(true)}>명함 만들기</Button>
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
                      {[card.clubName, card.university].filter(Boolean).join(' · ') ||
                        '동아리를 아직 안 적었습니다'}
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
                <div className="p7-card__qr">
                  <QRCodeSVG value={link} size={148} level="M" />
                </div>
                <p className="p7-card__code">{card.shareCode}</p>
                <p className="p7-card__hint">
                  상대가 이 QR 을 찍거나 코드를 적으면 서로 명함이 남습니다.
                </p>
                <div className="p7__pair">
                  <Button
                    variant="ghost"
                    onClick={async () => {
                      const result = await copyLink(link)
                      setCopied(result === 'copied' || result === 'done')
                    }}
                  >
                    {copied ? '복사했습니다' : '링크 복사'}
                  </Button>
                  <Button variant="ghost" onClick={() => setEditing(true)}>
                    고치기
                  </Button>
                </div>
              </div>

              <div className="p7__gap-14" />
              <p className="p7__notice">
                {card.sharePhone
                  ? '휴대폰 번호를 열어 뒀습니다. 교환한 사람에게 보입니다.'
                  : '휴대폰 번호는 닫혀 있습니다. 상대에게 보이지 않습니다.'}
              </p>
            </>
          )}

          <div className="p7__gap-26" />
          <SectionHeader title="코드로 연결하기" />
          <div className="lui-card p7-join">
            <p className="p7-empty__body">
              상대의 QR 을 찍기 어려우면 코드를 적으셔도 똑같이 연결됩니다.
            </p>
            <input
              className="lui-input"
              placeholder="상대 코드 여덟 글자"
              maxLength={16}
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
            />
            <Button
              disabled={!codeFromText(code)}
              onClick={() => {
                const found = codeFromText(code)
                if (found) navigate(P.cardOf(found) + (showId ? `?show=${showId}` : ''))
              }}
            >
              그 사람 보기
            </Button>
          </div>

          <div className="p7__gap-26" />
          <SectionHeader title="주고받은 사람" aside={`${exchanges.length}명`} />
          <div className="lui-card p7-list">
            {exchanges.length === 0 && (
              <p className="p7-empty__body">
                아직 없습니다. 공연에서 만난 사람과 코드를 주고받으시면 이 목록에 저장됩니다.
              </p>
            )}
            {exchanges.map((x) => (
              <ListRow
                key={x.card.id}
                avatar={(x.card.nickname || x.card.ownerName).slice(0, 1)}
                title={x.card.nickname || x.card.ownerName}
                sub={
                  [x.card.clubName, x.card.bio].filter(Boolean).join(' · ') ||
                  '소개를 안 적은 사람'
                }
                chevron
                onClick={() => navigate(P.cardOf(x.card.shareCode))}
              />
            ))}
          </div>

          {failed && <p className="p7__failed">{failed}</p>}
          <div className="p7__gap-26" />
        </div>
      </div>

      <Sheet
        open={editing}
        title={card ? '명함 고치기' : '명함 만들기'}
        onClose={() => setEditing(false)}
      >
        <p className="lui-menu__note">
          처음 만난 사람이 보는 한 장입니다. 이름과 한 줄이면 충분하고, 연락처는 열어 둔 것만
          보입니다.
        </p>
        <div className="p7-form">
          <input
            className="lui-input"
            placeholder="불러 줬으면 하는 이름"
            maxLength={24}
            value={draft.nickname}
            onChange={(e) => setDraft((d) => ({ ...d, nickname: e.target.value }))}
          />
          <textarea
            className="lui-input p7-form__bio"
            placeholder="한 줄 소개 (어느 밴드에서 무엇을 하는지)"
            maxLength={300}
            value={draft.bio}
            onChange={(e) => setDraft((d) => ({ ...d, bio: e.target.value }))}
          />
          <input
            className="lui-input"
            placeholder="관심사, 쉼표로 나눠서 (기타, 작곡, 재즈)"
            value={draft.interests}
            onChange={(e) => setDraft((d) => ({ ...d, interests: e.target.value }))}
          />
          <input
            className="lui-input"
            placeholder="인스타그램 아이디"
            maxLength={40}
            value={draft.instagram}
            onChange={(e) => setDraft((d) => ({ ...d, instagram: e.target.value }))}
          />
          <ListRow
            title="인스타그램 보여 주기"
            sub="교환한 사람에게만 보입니다"
            slot={
              <Toggle
                on={draft.shareInstagram}
                label="인스타그램 보여 주기"
                onChange={(next) => setDraft((d) => ({ ...d, shareInstagram: next }))}
              />
            }
          />
          <ListRow
            title="휴대폰 번호 보여 주기"
            sub="처음 만난 사람에게는 닫아 두길 권합니다"
            slot={
              <Toggle
                on={draft.sharePhone}
                label="휴대폰 번호 보여 주기"
                onChange={(next) => setDraft((d) => ({ ...d, sharePhone: next }))}
              />
            }
          />
        </div>
        <Button block disabled={busy || !draft.nickname.trim()} onClick={saveCard}>
          {busy ? '저장하는 중…' : card ? '이대로 고치기' : '명함 만들기'}
        </Button>
        {failed && <p className="p7__failed">{failed}</p>}
      </Sheet>
    </Phone>
  )
}

export default P7Card
