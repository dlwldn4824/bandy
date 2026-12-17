import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Phone from '../components/Phone.tsx'
import MoreMenu from '../components/MoreMenu.tsx'
import TopBar from '../components/TopBar.tsx'
import SectionHeader from '../components/SectionHeader.tsx'
import SummaryBox from '../components/SummaryBox.tsx'
import Button from '../components/Button.tsx'
import Icon from '../components/Icon.tsx'
import { P } from '../paths.ts'
import { invite as iv } from '../../mocks/bandyLight.ts'
import { canShareHere, copyLink, downloadStoryImage, shareBySms, shareHere } from '../share/share.ts'
import { useMyReservations } from '../tickets/reservations.ts'
import { usePublicShow } from '../shows/publicShow.ts'
import { showWhen } from '../calendar.ts'
import { DEMO } from '../demo.ts'
import PreviewImage from '../share/PreviewImage.tsx'
import './S15Invite.css'

/**
 * S15 친구 초대 — 내가 예매한 공연에 친구를 부릅니다.
 *
 * 무엇을 하는 화면인지 알 수 없었습니다. 「보낼 모습」 은 브라우저에서 따로
 * 그린 티켓 그림이었고, 실제로 링크를 보내면 그 그림이 아니라 밴디 로고가
 * 떴습니다. 「티켓 디자인」 과 「포스터 직접 올리기」 도 그 그림만 바꿨습니다 —
 * 고르고 올려도 받는 사람에게 가는 것은 하나도 달라지지 않았습니다.
 *
 * 지금은 한 가지만 합니다. **어느 공연에 부르는지** 를 맨 위에 말하고,
 * **받는 사람 대화창에 실제로 뜨는 모습**(포스터 · 제목 · 일시)을 보여 주고,
 * 보냅니다. 미리보기는 서버가 내주는 것과 같은 값입니다(`ogTicketApi.js`).
 *
 * 내가 예매한 공연 가운데 가장 가까운 것을 보냅니다. 없으면 없다고 말합니다.
 */
function whenOf(ms: number): string {
  if (!ms) return ''
  const d = new Date(ms)
  const day = ['일', '월', '화', '수', '목', '금', '토'][d.getDay()]
  const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
  return `${d.getMonth() + 1}.${d.getDate()} (${day}) ${hm}`
}

const S15Invite = () => {
  const navigate = useNavigate()
  const { items } = useMyReservations()
  const mine = DEMO
    ? null
    : (items
        .filter((r) => !r.pending && r.payState !== 'cancelled' && r.payState !== 'refunded')
        .filter((r) => !r.startsAt || r.startsAt > Date.now() - 6 * 60 * 60 * 1000)
        .sort((a, b) => (a.startsAt || Infinity) - (b.startsAt || Infinity))[0] ?? null)
  // 포스터와 공연장은 예매 기록에 없습니다 — 공연을 읽어 옵니다
  const remote = usePublicShow(mine?.eventId ?? '')
  const show = remote.state === 'found' ? remote.show : null
  const src = DEMO
    ? {
        title: iv.title,
        when: iv.when,
        ticketWhen: iv.ticketWhen,
        venue: iv.venue,
        poster: iv.poster as string | undefined,
        link: iv.link,
        fullLink: iv.fullLink,
      }
    : mine
      ? {
          title: show?.title || mine.eventTitle,
          when: [
            show?.at ? showWhen(show.at) : whenOf(mine.startsAt),
            show?.venue,
            show?.clubName || mine.clubName,
          ]
            .filter(Boolean)
            .join(' · '),
          ticketWhen: show?.at ? showWhen(show.at) : whenOf(mine.startsAt),
          venue: show?.venue || mine.clubName,
          poster: show?.poster,
          link: `hibandy.com/ui/show/${mine.eventId}`,
          fullLink: `https://www.hibandy.com/ui/show/${mine.eventId}`,
        }
      : null
  const [message, setMessage] = useState(DEMO ? iv.message : '')
  const said = message.trim() || (src ? `${src.title} 같이 보러 갑니다.` : '')
  const [toast, setToast] = useState<string | null>(null)

  const say = (text: string) => {
    setToast(text)
    window.setTimeout(() => setToast(null), 1800)
  }

  /** 기기의 공유 창 — 휴대폰에서는 여기에 카카오톡이 있습니다 */
  const send = async () => {
    if (!src) return
    const r = await shareHere(src.title, said, src.fullLink)
    if (r === 'failed') say('공유를 열지 못했습니다')
  }

  const copy = async () => {
    if (!src) return
    const r = await copyLink(src.fullLink)
    say(r === 'copied' ? '링크를 복사했습니다' : '복사가 막혀 있습니다. 주소를 길게 눌러 복사해 주세요')
  }

  const story = async () => {
    if (!src) return
    say('스토리 이미지를 만들고 있습니다…')
    const r = await downloadStoryImage({
      title: src.title,
      when: src.ticketWhen,
      venue: src.venue,
      // 저장소의 그림은 캔버스에 올리면 꺼낼 수 없습니다 — 스토리 그림은 글자만 씁니다
      poster: DEMO ? src.poster : undefined,
      link: src.link,
      theme: 'dark',
    })
    if (r === 'done') return say('인스타 스토리에 올려 주세요')
    say(r === 'downloaded' ? '이미지를 저장했습니다. 인스타에 올려 주세요' : '이미지를 만들지 못했습니다')
  }

  if (!src) {
    return (
      <Phone>
        <TopBar title="친구 초대" fallback={P.me} />
        <div className="lui-body">
          <div className="s15">
            <div className="s15__gap-26" />
            <div className="lui-card s15__none">
              <p className="s15__none-title">예매한 공연이 아직 없습니다</p>
              <p className="s15__none-body">
                공연을 예매하시면 그 공연의 링크를 친구에게 보내실 수 있습니다.
              </p>
              <Button variant="ghost" onClick={() => navigate(P.home)}>
                공연 둘러보기
              </Button>
            </div>
          </div>
        </div>
      </Phone>
    )
  }

  const ways = [
    ...(canShareHere() ? [{ id: 'share', icon: 'share' as const, label: '공유', run: send }] : []),
    { id: 'sms', icon: 'share-sms' as const, label: '문자', run: () => void shareBySms(said, src.fullLink) },
    { id: 'link', icon: 'share-link' as const, label: '링크 복사', run: copy },
    { id: 'story', icon: 'share-story' as const, label: '스토리', run: story },
  ]

  return (
    <Phone>
      <TopBar
        title="친구 초대"
        fallback={P.me}
        right={
          DEMO ? (
            <MoreMenu
              items={[
                { label: '문자로 초대', to: P.inviteSms },
                { label: '초대 카드 미리 보기', to: P.inviteCard(iv.eventId) },
              ]}
            />
          ) : undefined
        }
      />
      <div className="lui-body">
        <div className="s15">
          <div className="s15__gap-14" />
          <h1 className="s15__headline">예매한 공연에 친구를 초대합니다</h1>
          <p className="s15__lead">
            아래 링크를 보내시면 친구가 이 공연을 열어 보고 예매할 수 있습니다.
          </p>

          <div className="s15__gap-14" />
          <SectionHeader title="받는 사람에게 보이는 모습" />
          <div className="lui-card s15__preview">
            {/* 대화창에 뜨는 미리보기와 같은 그림 — 포스터가 없으면 밴디 기본 그림입니다 */}
            <PreviewImage showId={mine?.eventId ?? ''} poster={src.poster} title={src.title} />
            <div className="s15__meta">
              <span className="s15__title">{src.title}</span>
              <span className="s15__when">{src.when}</span>
              <span className="s15__link">{src.link}</span>
            </div>
          </div>

          <div className="s15__gap-26" />
          <SectionHeader title="함께 보낼 문구" aside={DEMO ? '기본 문구' : undefined} />
          <textarea
            className="lui-input s15__message"
            placeholder={`${src.title} 같이 보러 갑니다.`}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
          />

          <div className="s15__gap-26" />
          <SectionHeader title="어디로 보낼까요" />
          {/* 규칙 5 — 56px 원형 아이콘 버튼 + 아래 라벨 */}
          <div className="lui-share">
            {ways.map((way) => (
              <button key={way.id} type="button" className="lui-share__item" onClick={way.run}>
                <span className="lui-share__circle">
                  <Icon name={way.icon} size={23} />
                </span>
                <span className="lui-share__label">{way.label}</span>
              </button>
            ))}
          </div>

          {/* 초대를 세는 길이 없습니다 — 적어 둔 숫자는 데모에서만 보입니다 */}
          {DEMO && (
            <>
              <div className="s15__gap-26" />
              <SectionHeader title="내 초대 현황" aside="이번 공연" />
              <SummaryBox items={iv.stats} />
            </>
          )}

          {!canShareHere() && (
            <>
              <div className="s15__gap-14" />
              <p className="s15__notice">
                카카오톡으로 보내시려면 링크를 복사해 붙여 넣어 주세요. 휴대폰에서는 「공유」 가
                표시되어 카카오톡을 바로 고르실 수 있습니다.
              </p>
            </>
          )}
        </div>
      </div>

      {toast && <div className="s15__toast">{toast}</div>}

      <div className="lui-bottombar">
        <Button block flat onClick={canShareHere() ? send : copy}>
          {canShareHere() ? '초대 링크 보내기' : '초대 링크 복사'}
        </Button>
      </div>
    </Phone>
  )
}

export default S15Invite
