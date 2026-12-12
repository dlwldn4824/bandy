import { useEffect, useRef, useState } from 'react'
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
import { renderTicketImage, type TicketTheme } from '../share/ticketImage.ts'
import { copyLink, downloadStoryImage, shareBySms } from '../share/share.ts'
import { useMyReservations } from '../tickets/reservations.ts'
import { DEMO } from '../demo.ts'
import inviteTicket from '../assets/invite-ticket.png'
import './S15Invite.css'

const TICKET_THEMES: { key: TicketTheme; label: string }[] = [
  { key: 'dark', label: '검정' },
  { key: 'light', label: '흰색' },
  { key: 'poster', label: '포스터' },
]

/** S15 초대 보내기 — Figma 235:2 */
/*
  실제로 쓰는 사람에게도 적어 둔 공연(「멜로딕 단독 공연」)과 적어 둔 숫자
  (「보낸 초대 12명 · 링크를 연 사람 8명」)가 그대로 보였습니다. 그 공연은 없는
  공연이고, 초대를 세는 길도 없습니다. 이제 **내가 예매한 공연 가운데 가장 가까운
  것**을 보냅니다. 예매한 공연이 없으면 없다고 말합니다. 세지 않는 숫자는 뺐습니다.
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
          title: mine.eventTitle,
          when: [whenOf(mine.startsAt), mine.clubName].filter(Boolean).join(' · '),
          ticketWhen: whenOf(mine.startsAt),
          venue: mine.clubName,
          poster: undefined as string | undefined,
          link: `hibandy.com/ui/show/${mine.eventId}`,
          fullLink: `https://www.hibandy.com/ui/show/${mine.eventId}`,
        }
      : null
  const [message, setMessage] = useState(DEMO ? iv.message : '')
  const said = message.trim() || (src ? `${src.title} 같이 보러 가요.` : '')
  const [preview, setPreview] = useState<string | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const [theme, setTheme] = useState<TicketTheme>('dark')
  /** 직접 올린 포스터 — 올리면 티켓 그림이 이걸 씁니다 */
  const [poster, setPoster] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  const ticket = {
    title: src?.title ?? '',
    when: src?.ticketWhen ?? '',
    venue: src?.venue ?? '',
    poster: poster ?? src?.poster,
    link: src?.link ?? '',
    theme,
  }

  const pickPoster = (file: File | undefined) => {
    if (!file) return
    if (!file.type.startsWith('image/')) return say('이미지 파일만 올릴 수 있어요')
    // 큰 사진은 그리는 데 오래 걸립니다
    if (file.size > 8 * 1024 * 1024) return say('8MB 보다 작은 이미지로 올려 주세요')
    setPoster((old) => {
      if (old) URL.revokeObjectURL(old)
      return URL.createObjectURL(file)
    })
  }

  /**
   * 「보낼 모습」 미리보기.
   * MOCK: 서버(/api/og/:eventId)가 붙기 전까지 같은 레이아웃을 브라우저에서 그립니다.
   */
  useEffect(() => {
    let url: string | null = null
    let alive = true
    if (!src) return
    renderTicketImage(ticket, 'og')
      .then((blob) => {
        if (!alive) return
        url = URL.createObjectURL(blob)
        setPreview(url)
      })
      .catch(() => {
        /* 못 그리면 아래에서 기본 티켓 이미지를 보여 줍니다 */
      })
    return () => {
      alive = false
      if (url) URL.revokeObjectURL(url)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [theme, poster, src?.link])

  const say = (text: string) => {
    setToast(text)
    window.setTimeout(() => setToast(null), 1800)
  }

  const onChannel = async (id: string) => {
    if (!src) return
    if (id === 'sms') return void shareBySms(said, src.fullLink)
    if (id === 'link') {
      const r = await copyLink(src.fullLink)
      return say(r === 'copied' ? '링크를 복사했어요' : '복사가 막혀 있어요. 주소를 길게 눌러 복사해 주세요')
    }
    if (id === 'story') {
      say('스토리 이미지를 만들고 있어요…')
      const r = await downloadStoryImage(ticket)
      if (r === 'done') return say('인스타 스토리에 올려 주세요')
      return say(r === 'downloaded' ? '이미지를 저장했어요. 인스타에 올려 주세요' : '이미지를 만들지 못했어요')
    }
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

  return (
    <Phone>
      <TopBar
        title="초대하기"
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
          <SectionHeader title="보낼 모습" aside="미리보기" />
          <div className="lui-card s15__preview">
            <img src={preview ?? inviteTicket} alt="문자로 보낼 때 보이는 티켓 모습" />
            <div className="s15__meta">
              <span className="s15__title">{src.title}</span>
              <span className="s15__when">{src.when}</span>
              <span className="s15__link">{src.link}</span>
            </div>
          </div>

          <div className="s15__gap-26" />
          <SectionHeader title="티켓 디자인" aside={poster ? '올린 사진' : DEMO ? '기본 포스터' : undefined} />
          <div className="s15__themes">
            {TICKET_THEMES.map((t) => (
              <button
                key={t.key}
                type="button"
                aria-pressed={t.key === theme}
                className={`s15-theme${t.key === theme ? ' s15-theme--on' : ''}`}
                onClick={() => setTheme(t.key)}
              >
                <span className={`s15-theme__chip s15-theme__chip--${t.key}`} />
                {t.label}
              </button>
            ))}
          </div>

          <div className="s15__gap-14" />
          <button type="button" className="s15__upload" onClick={() => fileRef.current?.click()}>
            <Icon name="plus" size={18} />
            {poster ? '다른 포스터로 바꾸기' : '포스터 직접 올리기'}
          </button>
          {poster && (
            <button
              type="button"
              className="s15__upload-undo"
              onClick={() => {
                URL.revokeObjectURL(poster)
                setPoster(null)
              }}
            >
              올린 사진 지우기
            </button>
          )}
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => {
              pickPoster(e.target.files?.[0])
              // 같은 파일을 다시 골라도 바뀌게
              e.target.value = ''
            }}
          />

          <div className="s15__gap-26" />
          <SectionHeader title="같이 보낼 말" aside={DEMO ? '기본 문구' : undefined} />
          <textarea
            className="lui-input s15__message"
            placeholder={`${src.title} 같이 보러 가요.`}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
          />

          <div className="s15__gap-26" />
          <SectionHeader title="어디로 보낼까요" />
          {/* 규칙 5 — 56px 원형 아이콘 버튼 + 아래 라벨, 카카오톡만 #FEE500 */}
          <div className="lui-share">
            {/* 카카오톡은 아직 보낼 수 없어서 뺐습니다 — 눌러도 「아직이에요」 만 나오던 버튼입니다 */}
            {iv.channels.filter((ch) => ch.id !== 'kakao').map((ch) => (
              <button
                key={ch.id}
                type="button"
                className="lui-share__item"
                onClick={() => onChannel(ch.id)}
              >
                <span
                  className={`lui-share__circle${ch.id === 'kakao' ? ' lui-share__circle--kakao' : ''}`}
                >
                  <Icon name={ch.icon} size={23} />
                </span>
                <span className="lui-share__label">{ch.label}</span>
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

          <div className="s15__gap-14" />
          <p className="s15__notice">
            {DEMO ? iv.notice : '링크를 받은 사람은 로그인 없이 공연을 보고 예매할 수 있습니다.'}
          </p>
        </div>
      </div>

      {toast && <div className="s15__toast">{toast}</div>}

      <div className="lui-bottombar">
        <Button
          block
          flat
          onClick={() => {
            shareBySms(said, src.fullLink)
            // 「문자로 받은 모습」 은 적어 둔 견본 화면입니다 — 데모에서만 넘어갑니다
            if (DEMO) navigate(P.inviteSms)
          }}
        >
          문자로 초대 보내기
        </Button>
      </div>
    </Phone>
  )
}

export default S15Invite
