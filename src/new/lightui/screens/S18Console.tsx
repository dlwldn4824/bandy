import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Phone from '../components/Phone.tsx'
import TopBar from '../components/TopBar.tsx'
import TabBar from '../components/TabBar.tsx'
import SectionHeader from '../components/SectionHeader.tsx'
import ListRow from '../components/ListRow.tsx'
import Icon from '../components/Icon.tsx'
import MoreMenu from '../components/MoreMenu.tsx'
import { P } from '../paths.ts'
import { useMembers } from '../auth/members.ts'
import { useJoinInbox } from '../auth/joinInbox.ts'
import { useMembership } from '../auth/membership.ts'
import Sheet from '../components/Sheet.tsx'
import InviteSheet from '../clubs/InviteSheet.tsx'
import { freshClub, useIsDemoClub } from '../clubs/owner.ts'
import { useMyShows } from '../shows/myShows.ts'
import { showWhen } from '../calendar.ts'
import { STAGE, useStages } from '../shows/stage.ts'
import { useOpsTodo } from '../clubs/opsTodo.ts'
import { sharedShowLine, useExchange } from '../clubs/exchange.ts'
import { getSession } from '../auth/kakao.ts'
import VerifyEmail from '../auth/VerifyEmail.tsx'
import { clubConsole as c } from '../../mocks/bandyLight.ts'
import OtherClubJoins from '../auth/OtherClubJoins.tsx'
import BookerBar from '../tickets/BookerBar.tsx'
import EncoreBoard from '../shows/EncoreBoard.tsx'
import { useClubReservations } from '../tickets/clubReservations.ts'
import CoachMarks, { type CoachStep } from '../components/CoachMarks.tsx'
import { useRemembered } from '../local/remember.ts'
import OpsPushAsk from '../push/OpsPushAsk.tsx'
import './S18Console.css'

/**
 * S18 운영 — 운영진의 탭.
 *
 * 「공연 관리」 라는 이름으로 마이 안에 있던 화면입니다. 운영진이 제일 자주
 * 여는 곳인데 마이를 거쳐야 했고, 교류는 동아리 탭과 동아리 페이지의 ⋯ 에
 * 흩어져 있었습니다. 아래 막대에 운영진에게만 서는 탭으로 올리고, 할 일 ·
 * 공연 · 교류 · 동아리를 한 화면에 모읍니다.
 *
 * 맨 위는 **지금 할 일**입니다. 확인할 입금, 오늘 공연의 입장, 들어온 참여
 * 신청, 받은 교류 신청 — 기다리는 사람이 있는 것만 섭니다.
 */

const MenuRow = ({
  title,
  value,
  onClick,
  coach,
  sub,
  pill,
  alert,
}: {
  title: string
  value?: string
  onClick: () => void
  /** 화면 안내가 밝힐 자리 이름 */
  coach?: string
  /** 무엇을 하는 곳인지 한 줄 */
  sub?: string
  /** 오른쪽의 검은 표시 — 이 줄이 하는 일을 한 단어로 */
  pill?: string
  /** 기다리는 일이 있을 때 — 값을 알림 배지처럼 빨갛게 */
  alert?: boolean
}) => (
  <button type="button" className="s18-menu-row" data-coach={coach} onClick={onClick}>
    <span className="s18-menu-row__title">
      {title}
      {sub && <span className="s18-menu-row__sub">{sub}</span>}
    </span>
    {value && <span className={`s18-menu-row__value${alert ? ' s18-menu-row__value--alert' : ''}`}>{value}</span>}
    {pill && <span className="s18-menu-row__pill">{pill}</span>}
    <Icon name="chevron-right" size={18} className="s18-menu-row__chev" />
  </button>
)

type MenuKey = (typeof c.menu)[number]['key']

/** 줄을 묶는 순서 — 공연을 굴리는 일, 다른 동아리와의 일, 우리 동아리의 일 */
// 「공연장 찾기」 는 아직 되는 일이 아니라 줄을 뺐습니다
/* 「공연 당일」 줄은 뺐습니다 — 「입장 관리」 와 이름이 헷갈렸고, 공연이 여럿이어도 늘 가장
   가까운 공연 하나만 열렸습니다. 타임라인 · 공지는 그 공연의 상태 화면 ⋯ 안에 있습니다 */
const SHOW_KEYS: MenuKey[] = ['deposits', 'entry', 'settlement']
/**
 * 「공연 운영」 세 줄은 이름만으로는 무엇을 하는 곳인지 안 보였습니다 — 특히 입장 관리는
 * 공연 날 운영진이 QR 을 찍는 자리인데 그냥 한 줄이었습니다. 하는 일을 한 줄씩 적고,
 * 입장 관리에만 오른쪽에 검은 「QR 스캔」 표시를 둡니다. (줄 앞 그림 칸은 넣었다가 뺐습니다.)
 */
const SHOW_ROW: Partial<Record<MenuKey, { sub: string; pill?: string }>> = {
  deposits: { sub: '통장을 보고 입금을 확인합니다' },
  entry: { sub: '공연 날 관객의 QR을 찍어 입장시킵니다', pill: 'QR 스캔' },
  settlement: { sub: '입금 확인된 금액과 예매 · 입장 수를 봅니다' },
}
const ROW = Object.fromEntries(c.menu.map((row) => [row.key, row])) as Record<
  MenuKey,
  (typeof c.menu)[number]
>

/**
 * 운영 탭을 처음 연 운영진에게 — 위에서 아래로, 동아리를 만든 뒤 하게 되는 순서입니다.
 * 버튼 이름은 그 화면에 적힌 그대로 씁니다. 이름이 바뀌면 여기도 고쳐야 합니다.
 */
const COACH: CoachStep[] = [
  {
    target: 'invite',
    title: '1. 부원 초대',
    body: '링크나 코드를 보내 사람을 부릅니다.\n「부원으로」는 계속 쓰는 코드라 단체 채팅방에 올리면 됩니다.\n「운영진으로」는 한 사람만 쓸 수 있는 코드입니다.',
  },
  {
    target: 'joins',
    title: '2. 들어온 신청',
    body: '참여 신청이 오면 여기에 대기 인원이 표시됩니다.\n승인하면 부원이 됩니다.',
  },
  {
    target: 'members',
    title: '3. 운영진 정하기',
    body: '부원 목록에서 「운영진으로 지정」을 누르면 그 사람이 운영진이 됩니다.\n입금 확인과 QR 입장 처리는 운영진만 할 수 있습니다.\n운영진은 두 명 이상 두는 것이 안전합니다.',
  },
  {
    target: 'shows',
    title: '4. 공연 만들기',
    body: '「+ 공연 만들기」로 공연을 올립니다.\n올린 공연을 누르면 단계별로 할 일이 나옵니다.',
  },
  {
    target: 'deposits',
    title: '5. 입금 관리',
    body: '통장을 보고 예매자의 입금을 확인하는 곳입니다.\n확인하면 그 관객의 티켓에 QR이 표시됩니다.',
  },
  {
    target: 'entry',
    title: '6. 입장 관리',
    body: '공연 당일 입구에서 관객 티켓의 QR을 찍습니다.\n운영진으로 로그인한 휴대폰이나 아이패드에서만 열립니다.\nQR이 인식되지 않으면 이름으로 찾아 입장 처리합니다.',
  },
  {
    target: 'account',
    title: '7. 입금 계좌',
    body: '예매자가 입금할 계좌를 등록합니다.\n등록한 계좌는 예매자 화면에 표시됩니다.',
  },
]

const S18Console = () => {
  const navigate = useNavigate()
  // 부원 수는 세어서 적습니다 — 목에 박아 두면 올리고 내려도 그대로입니다
  const { members, managers } = useMembers()
  const { pending } = useJoinInbox()
  // 공연이 지금 어디쯤인지 — 「입금 35/42」 만 있으면 아직 안 연 공연도 같아 보입니다
  const stageOf = useStages()
  /**
   * 머리에 쓰는 동아리는 **내 동아리**입니다 (M7).
   * 목에 「멜로딕 · 광운대」 가 박혀 있어서, 다른 동아리 운영진으로 들어와도
   * 멜로딕 운영 화면처럼 보였습니다. 아래 공연 목록은 아직 목이라 멜로딕
   * 것이지만, 적어도 이름이 거짓말을 하지는 않게 둡니다.
   */
  const { membership, memberships, switchMembership } = useMembership()
  const [switching, setSwitching] = useState(false)
  /**
   * 부원을 부르는 자리를 운영 화면에도 둡니다.
   *
   * 운영진이 하루에 한 번 여는 화면이 여기입니다. 「부원 0명」 을 보는 자리도
   * 여기고요. 보고 나서 부르려면 부원 화면까지 들어가야 했습니다.
   */
  const [inviting, setInviting] = useState(false)
  /** 끝난 공연을 다 펴 볼지 */
  const [allPast, setAllPast] = useState(false)
  /** 화면 안내를 봤는지 — 한 번 보면 다시 띄우지 않고, ⋯ 에서 다시 볼 수 있습니다 */
  const [coached, setCoached] = useRemembered<boolean>('coachConsole', false)
  const club = membership?.role === 'manager' ? membership : null
  /** 운영하는 동아리만 — 부원으로 든 동아리를 고르면 이 탭이 열리지 않습니다 */
  const mine = memberships.filter((m) => m.role === 'manager')
  const { needPay, today } = useOpsTodo()
  const exchange = useExchange(club?.clubId)
  /*
    운영진은 메일 주소도 확인합니다. 정산 · 환불처럼 글로 남아야 하는 연락을
    받는 사람이기 때문입니다. 관객과 부원에게는 청하지 않습니다.
  */
  const session = getSession()
  const [verifyingMail, setVerifyingMail] = useState(false)
  const needMail = !!session && !session.emailVerifiedAt
  /**
   * 적어 둔 공연·입금은 멜로딕 것입니다. 다른 동아리로 들어온 사람에게
   * 남의 42건을 보여 주느니 빈 화면이 낫습니다 — 그게 실제 모습입니다.
   */
  const demo = useIsDemoClub()
  /** 우리가 만든 공연이 먼저입니다 — 방금 만들었는데 안 보이면 안 만들어진 것입니다 */
  const made = useMyShows().map((show) => ({
    id: show.id,
    thumb: show.poster,
    title: show.title,
    // 공연장을 안 적은 공연에 「18:00 · 」 처럼 가운뎃점만 남지 않게
    when: [showWhen(show.at), show.venue].filter(Boolean).join(' · '),
    at: show.at,
    paid: 0,
    total: 0,
    urgent: false,
  }))
  /*
    끝난 공연을 「끝난 공연」 칸으로 보냅니다.

    전에는 서버에서 온 공연을 전부 「다가오는 공연」에 넣고, 「끝난 공연」
    칸은 데모일 때만 채웠습니다. 실제 동아리에게 그 칸은 늘 비어 있었고,
    서버가 지난 공연을 빼고 주고 있었으니 아무도 눈치채지 못했습니다.
    Melodic 은 올린 공연 넷이 다 지난 것이어서 공연 관리가 통째로
    「아직 올린 공연이 없어요」로 떴습니다.

    가르는 기준은 제 날짜 계산이 아니라 stage.ts 의 단계입니다. 거기서
    이미 「날이 지났으면 무엇을 눌러 뒀든 정산」이라고 정하고 있어서,
    여기서 날짜를 또 따지면 두 곳의 기준이 어긋날 수 있습니다. 공연
    당일(today)은 아직 할 일이 남은 날이라 다가오는 쪽에 둡니다.

    끝난 쪽은 최근 것이 위로 옵니다 — 정산과 후기는 방금 끝난 공연에
    할 일이지, 재작년 공연에 할 일이 아닙니다.
  */
  const ended = made.filter((s) => stageOf(s) === 'settling')
  const upcoming = [...made.filter((s) => stageOf(s) !== 'settling'), ...(demo ? c.upcoming : [])]
  /*
    예매 중인 공연의 예매자 수 — 화면 맨 위에 둡니다. 예매 기간에 운영진이
    제일 자주 보는 숫자인데, 공연 → 단계 → 예매자로 세 번 들어가야 했습니다.
    동아리 예매를 한 번만 불러와 공연별로 나눕니다. 견본 공연은 세지 않습니다.
  */
  const selling = made.filter((s) => stageOf(s) === 'selling')
  const { load: booked } = useClubReservations(club && selling.length > 0 ? club.clubId : '')
  const bookersOf = (showId: string) => {
    if (booked.state !== 'ready') return null
    const live = booked.rows.filter((r) => r.eventId === showId && r.payState !== 'cancelled')
    return { total: live.length, headcount: live.reduce((sum, r) => sum + (r.headcount || 1), 0) }
  }
  const past = [
    ...[...ended]
      .sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0))
      .map((s) => ({ ...s, state: STAGE[stageOf(s)].label })),
    ...(demo ? c.past : []),
  ]

  /*
    지금 할 일. 기다리는 사람이 있는 것만 올립니다 — 늘 깔려 있는 줄은
    할 일로 읽히지 않습니다.
  */
  const asked = exchange.pendingReceived
  const todo: { key: string; title: string; sub: string; to?: string; run?: () => void; on: boolean }[] = [
    ...(today.length > 0
      ? [{ key: 'entry', title: '오늘 공연 · 입장 관리', sub: `${today[0].title} · QR 스캔`, to: P.entry, on: true }]
      : []),
    ...(needPay > 0
      ? [{ key: 'pay', title: `확인할 입금 ${needPay}건`, sub: '통장을 보고 확인하면 관객의 QR이 표시됩니다', to: P.deposits, on: false }]
      : []),
    ...(pending.length > 0
      ? [{ key: 'joins', title: `들어온 참여 신청 ${pending.length}명`, sub: '승인하면 부원이 됩니다', to: P.joinRequests, on: false }]
      : []),
    ...(asked.length > 0
      ? [{
          key: 'exchange',
          // 상대가 우리를 함께 여는 동아리로 올린 공연 — 무엇을 확인하는지 적습니다
          title: asked.every((a) => a.sharedShow) ? `공동 공연 확인 요청 ${asked.length}건` : `받은 교류 신청 ${asked.length}건`,
          sub:
            asked.length > 1
              ? `${asked[0].fromClubName} 외 ${asked.length - 1}곳`
              : asked[0].sharedShow
                ? `${asked[0].fromClubName} · ${sharedShowLine(asked[0].sharedShow)}`
                : `${asked[0].fromClubName}에서 보냈습니다`,
          to: P.connections,
          on: false,
        }]
      : []),
    ...(needMail
      ? [{
          key: 'mail',
          title: '메일 주소 확인하기',
          sub: '정산과 환불 안내를 받을 주소입니다',
          run: () => setVerifyingMail(true),
          on: false,
        }]
      : []),
  ]

  /** 메뉴 한 줄이 어디로 가는지. 갈 곳이 없으면 줄을 안 그립니다 */
  const to = (key: MenuKey): string | null => {
    if (key === 'joins') return P.joinRequests
    if (key === 'members') return P.clubMembers
    if (key === 'venues') return P.openDays
    if (key === 'teams') return P.clubOps
    if (key === 'deposits') return P.deposits
    if (key === 'entry') return P.entry
    if (key === 'settlement') return P.settlement
    /*
      「공연 당일」 은 다가오는 첫 공연을 엽니다. 전에는 적어 둔 공연의 id 를
      넣어서, 어느 동아리든 멜로딕 견본 공연의 타임라인이 열렸습니다.
    */
    return upcoming[0] ? P.run(upcoming[0].id) : null
  }
  const valueOf = (key: MenuKey): string => {
    if (key === 'members') return `${members.length}명 · 운영진 ${managers.length}명`
    if (key === 'joins') return pending.length > 0 ? `${pending.length}명 대기` : '없음'
    if (demo) return ROW[key].value
    if (key === 'deposits') return needPay > 0 ? `확인 ${needPay}건` : ''
    if (key === 'entry') return today.length > 0 ? '오늘 공연' : ''
    if (key === 'run') return upcoming[0]?.title ?? ''
    return ''
  }
  const rows = (keys: MenuKey[]) =>
    keys.map((key) => {
      const dest = to(key)
      return dest ? (
        <MenuRow key={key} coach={key} title={ROW[key].title} value={valueOf(key)} onClick={() => navigate(dest)} {...SHOW_ROW[key]} alert={key === 'deposits' && !demo && needPay > 0} />
      ) : null
    })

  return (
    <Phone>
      {/* 탭의 첫 화면이라 뒤로 가기가 없습니다 */}
      <TopBar
        title="운영"
        back={false}
        right={
          <MoreMenu
            items={[
              { label: '공연 만들기', to: P.showNew },
              { label: '모집 글 쓰기', sub: '함께 공연할 팀 구하기', to: P.recruitNew },
              { label: '화면 안내 다시 보기', onSelect: () => setCoached(false) },
            ]}
          />
        }
      />
      <div className="lui-body">
        <div className="s18">
          {club &&
            selling.map((show) => (
              <div key={show.id} className="s18__booker">
                <BookerBar
                  title={show.title}
                  count={bookersOf(show.id)}
                  failed={booked.state === 'error'}
                  onOpen={() => navigate(P.showGuests(show.id))}
                />
              </div>
            ))}
          {/* 오늘 공연의 앵콜 투표 — 공연 중에 세 번 들어가지 않고 봅니다 */}
          {club &&
            today.map((show) => (
              <div key={show.id} className="s18__booker">
                <EncoreBoard showId={show.id} onOpen={() => navigate(P.showExtras(show.id))} />
              </div>
            ))}
          <OtherClubJoins />
          {/* 한 사람이 동아리를 둘 이상 운영할 수 있습니다 — 학교 동아리와
              직장인 밴드처럼. 둘 이상일 때만 바꾸는 자리를 둡니다. */}
          {mine.length > 1 ? (
            <button
              type="button"
              className="s18__club s18__club--switch"
              onClick={() => setSwitching(true)}
            >
              {membership?.clubName ?? c.club.name}
              <Icon name="chevron-right" size={16} className="s18__club-chev" />
            </button>
          ) : (
            <p className="s18__club">{membership?.clubName ?? c.club.name}</p>
          )}
          <div className="s18__gap-6" />
          <p className="s18__line">
            {/* 셉니다 — 방금 만든 공연이 있는데 「없어요」 라고 하면 안 만들어진 줄 압니다 */}
            {demo
              ? c.summaryLine
              : todo.length > 0
                ? `지금 할 일 ${todo.length}가지`
                : '지금 처리할 일이 없습니다'}
          </p>

          {todo.length > 0 && (
            <>
              <div className="s18__gap-14" />
              <div className="s18-todo">
                {todo.map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    className={`s18-todo__row${item.on ? ' s18-todo__row--on' : ''}`}
                    onClick={() => (item.run ? item.run() : item.to && navigate(item.to))}
                  >
                    <span className="s18-todo__main">
                      <span className="s18-todo__title">{item.title}</span>
                      <span className="s18-todo__sub">{item.sub}</span>
                    </span>
                    <Icon name="chevron-right" size={16} />
                  </button>
                ))}
              </div>
            </>
          )}

          {/*
            부원 일은 맨 위에 둡니다. 「들어온 신청」 「부원」 「부원 초대」 가 화면
            맨 아래 「동아리」 묶음에 있어서, 신청을 받으려면 끝까지 내려야 했습니다.
          */}
          <div className="s18__gap-14" />
          {/* 예매 · 입금 · 신청이 와도 앱을 열어야 알았습니다. 운영진에게만, 아직 안 켠 기기에만 묻습니다 */}
          {!demo && club && <OpsPushAsk />}
          <div className="s18-quick">
            {club && (
              <button type="button" className="s18-quick__btn s18-quick__btn--lead" data-coach="invite" onClick={() => setInviting(true)}>
                <span className="s18-quick__title">부원 초대</span>
                <span className="s18-quick__sub">링크 보내기</span>
              </button>
            )}
            <button
              type="button"
              className={`s18-quick__btn${pending.length > 0 ? ' s18-quick__btn--on' : ''}`}
              data-coach="joins"
              onClick={() => navigate(P.joinRequests)}
            >
              <span className="s18-quick__title">들어온 신청</span>
              <span className="s18-quick__sub">
                {pending.length > 0 ? `${pending.length}명 대기` : '없음'}
              </span>
            </button>
            <button type="button" className="s18-quick__btn" data-coach="members" onClick={() => navigate(P.clubMembers)}>
              <span className="s18-quick__title">부원</span>
              <span className="s18-quick__sub">{members.length}명</span>
            </button>
          </div>

          <div className="s18__gap-22" />
          {/* 화면 안내가 머리글의 「+ 공연 만들기」까지 함께 밝히도록 한 칸으로 묶습니다 */}
          <div data-coach="shows">
          <SectionHeader
            title={`다가오는 공연 ${upcoming.length}`}
            aside="+ 공연 만들기"
            onAside={() => navigate(P.showNew)}
          />
          <div className="lui-card s18__group">
            {upcoming.length === 0 && (
              <div className="s18-empty">
                <p className="s18-empty__title">{freshClub.shows}</p>
                <p className="s18-empty__body">{freshClub.showsBody}</p>
              </div>
            )}
            {upcoming.map((show) => (
              <ListRow
                key={show.id}
                /* 포스터를 아직 안 올린 공연 — 남의 포스터를 빌려 쓰지 않습니다 */
                avatar={show.thumb ? <img src={show.thumb} alt="" /> : '공연'}
                title={show.title}
                sub={`${STAGE[stageOf(show)].label} · ${show.when}`}
                slot={
                  /* 아직 안 판 공연에 「입금 0/0」 은 셀 것이 없다는 뜻이 아닙니다 */
                  show.total > 0 ? (
                    /* 규칙 7 — 미입금이 남은 공연만 빨강 */
                    <span className={`lui-pill lui-pill--lg${show.urgent ? '' : ' lui-pill--outline'}`}>
                      입금 {show.paid}/{show.total}
                    </span>
                  ) : undefined
                }
                chevron
                onClick={() => navigate(P.showStage(show.id))}
              />
            ))}
          </div>
          </div>

          <div className="s18__gap-26" />
          <SectionHeader title="공연 운영" />
          <div className="lui-card s18__menu">{rows(SHOW_KEYS)}</div>

          {/*
            교류 — 다른 동아리와 주고받는 일. 받은함은 동아리 탭 안에, 모집 글은
            마이 안에 따로 있어서 둘이 같은 일이라는 것이 안 보였습니다.
          */}
          <div className="s18__gap-26" />
          <SectionHeader title="교류" />
          <div className="lui-card s18__menu">
            <MenuRow
              title="교류 동아리"
              value={
                demo
                  ? ''
                  : exchange.state !== 'ready'
                    ? ''
                    : asked.length > 0
                      ? `받은 신청 ${asked.length}건`
                      : exchange.partners.length > 0
                        ? `${exchange.partners.length}곳`
                        : '아직 없음'
              }
              onClick={() => navigate(P.connections)}
            />
            <MenuRow
              title={ROW.teams.title}
              value={demo ? ROW.teams.value : '모집 글 · 교류해 볼 동아리'}
              onClick={() => navigate(P.clubOps)}
            />
          </div>

          <div className="s18__gap-26" />
          <SectionHeader title="동아리" />
          <div className="lui-card s18__menu">
            {/* 소개·인스타·유튜브·창단 — 찾기 화면에서 두 동아리를 가르는 값입니다 */}
            <MenuRow title="동아리 소개" value="" onClick={() => navigate(P.clubProfile)} />
            <MenuRow coach="account" title="입금 계좌" value="" onClick={() => navigate(P.bankAccount)} />
          </div>

          {/*
            끝난 공연은 맨 아래에, 둘만 보여 줍니다. 지난 공연을 여덟 개 올린 동아리는
            화면 절반이 「정산」 이 붙은 줄이었습니다. 할 일은 위쪽 「지금 할 일」 에 있고,
            여기는 찾아볼 때만 폅니다.
          */}
          {past.length > 0 && (
            <>
              <div className="s18__gap-26" />
              <SectionHeader title={`끝난 공연 ${past.length}`} />
              <div className="lui-card s18__group">
                {(allPast ? past : past.slice(0, 2)).map((show) => (
                  <ListRow
                    key={show.id}
                    /* 포스터를 아직 안 올린 공연 — 남의 포스터를 빌려 쓰지 않습니다 */
                    avatar={show.thumb ? <img src={show.thumb} alt="" /> : '공연'}
                    title={show.title}
                    sub={show.when}
                    chevron
                    onClick={() => navigate(P.showStage(show.id))}
                  />
                ))}
              </div>
              {!allPast && past.length > 2 && (
                <button type="button" className="s18__more" onClick={() => setAllPast(true)}>
                  더보기
                </button>
              )}
            </>
          )}

          <div className="s18__gap-22" />
          <p className="s18__note">{c.note}</p>
        </div>
      </div>

      <Sheet open={switching} title="어느 동아리로 볼까요" onClose={() => setSwitching(false)}>
        <div className="s18-switch">
          {mine.map((m) => (
            <button
              key={m.clubId}
              type="button"
              className={`s18-switch__row${m.clubId === membership?.clubId ? ' s18-switch__row--on' : ''}`}
              onClick={() => {
                switchMembership(m.clubId)
                setSwitching(false)
              }}
            >
              <span className="s18-switch__name">{m.clubName}</span>
              <span className="s18-switch__sub">
                {m.role === 'manager' ? '운영진' : '부원'}
                {m.verified ? ' · 학교 인증됨' : ''}
              </span>
            </button>
          ))}
        </div>
      </Sheet>

      {club && (
        <InviteSheet
          clubId={club.clubId}
          clubName={club.clubName}
          code={club.code}
          open={inviting}
          onClose={() => setInviting(false)}
        />
      )}

      {/* 「공연 만들기」 는 「다가오는 공연」 머리글 오른쪽에 있습니다 — 맨 아래 큰 버튼은 뺐습니다 */}
      <VerifyEmail open={verifyingMail} onClose={() => setVerifyingMail(false)} />
      {club && !coached && <CoachMarks steps={COACH} onDone={() => setCoached(true)} />}
      <TabBar active="ops" />
    </Phone>
  )
}

export default S18Console
