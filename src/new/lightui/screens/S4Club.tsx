import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import TopBar from '../components/TopBar.tsx'
import Phone from '../components/Phone.tsx'
import TabBar from '../components/TabBar.tsx'
import SectionHeader from '../components/SectionHeader.tsx'
import ListRow from '../components/ListRow.tsx'
import Button from '../components/Button.tsx'
import Icon from '../components/Icon.tsx'
import MoreMenu from '../components/MoreMenu.tsx'
import { P } from '../paths.ts'
import { topicParticle } from '../korean.ts'
import { useGoBack } from '../useGoBack.ts'
import { useMembership } from '../auth/membership.ts'
import { copyLink, shareBySms } from '../share/share.ts'
import ReportMenu from '../safety/ReportMenu.tsx'
import InviteSheet from '../clubs/InviteSheet.tsx'
import ExchangeSheet from '../clubs/ExchangeSheet.tsx'
import { clubFor, clubNotFound } from '../../mocks/bandyLight.ts'
import { DEMO } from '../demo.ts'
import { clubIdParts, handleOf, useClubDetail } from '../clubs/detail.ts'
import { getSession } from '../auth/kakao.ts'
import { useFollows } from '../clubs/follows.ts'
import { agoText, useClubNews, WORD_MAX } from '../clubs/news.ts'
import { standingWith, useExchange } from '../clubs/exchange.ts'
import Face from '../components/Face.tsx'
import Sheet from '../components/Sheet.tsx'
import JoinAskSheet from '../clubs/JoinAskSheet.tsx'
import PeopleSheet from '../clubs/PeopleSheet.tsx'
import { hasAuthToken } from '../auth/bandyApi.ts'
import { rememberClubJoin, useClubJoin } from '../auth/clubJoin.ts'
import './S4Club.css'

/** S4 동아리 상세 — Figma 207:2 */
const S4Club = () => {
  const navigate = useNavigate()
  const [reporting, setReporting] = useState(false)
  /** 지난 공연은 여섯 개까지 먼저 보이고, 「더보기」 로 나머지를 폅니다 */
  const [allPast, setAllPast] = useState(false)
  /**
   * 공유 시트에는 「링크 복사」 와 「문자로 보내기」 만 있었습니다. 둘 다
   * **구경하러 오라는** 말이고, 우리 동아리를 보고 있는 운영진이 하려는 것은
   * 보통 **부원을 부르는** 일입니다. 그래서 운영진에게는 초대도 같이 둡니다.
   */
  const [inviting, setInviting] = useState(false)
  /** 교류 신청 시트 — 다른 동아리 페이지에서 운영진에게만 열립니다 */
  const [asking, setAsking] = useState(false)
  /* 링크를 복사했는지 말해 주지 않으면 눌린 줄 모르고 또 누릅니다 */
  const [copied, setCopied] = useState(false)
  const goBack = useGoBack()
  /*
    주소에 공연이 없을 때 데모 공연으로 떨어지고 있었습니다. 길이
    바뀌거나 주소가 모자라면 조용히 남의(적어 둔) 공연이 열립니다.
    없으면 없다고 해야 합니다.
  */
  const { clubId = '' } = useParams()

  /**
   * 「내가 운영진인가」 가 아니라 「이 동아리의 운영진인가」 입니다.
   *
   * 앞의 것만 보고 있었습니다. 그래서 어느 동아리 운영진이 남의 동아리
   * 페이지를 열면 거기에도 「공연 관리」 가 떴고, 눌러 보면 자기 동아리
   * 콘솔이 열렸습니다. 남의 집 문에 우리 집 열쇠가 걸려 있었습니다.
   */
  const { membership, memberships, switchMembership } = useMembership()
  const manages = membership?.role === 'manager'
  /*
    「내가 운영하는 동아리인가」 는 보고 있는 동아리가 아니라 **소속**으로
    봅니다. 두 동아리의 운영진인데 한쪽 페이지를 열면, 보고 있는 쪽이
    아니라는 이유로 관리 길이 사라졌습니다.
  */
  const myClub = !!memberships.find((m) => m.clubId === clubId && m.role === 'manager')
  /*
    소식을 올리는 것은 **운영진**입니다 — 동아리 꾸미기와 같습니다.
    동아리 이름으로 나가는 글이라 아무나 올리면 누가 올린 것인지
    동아리도 읽는 사람도 알 수가 없습니다. 부원은 읽습니다.
  */
  const mySeat = memberships.find((m) => m.clubId === clubId && m.role === 'manager')
  /*
    운영 화면(꾸미기·모집·공연 관리)은 「보고 있는 동아리」 를 봅니다.
    두 동아리의 운영진이 한쪽 페이지에서 눌렀을 때 다른 쪽이 열리면
    안 되므로, 들어가기 전에 이 동아리로 맞춰 둡니다.
  */
  const enterOps = (to: string) => {
    switchMembership(clubId)
    navigate(to)
  }

  const { forClub, post } = useClubNews()
  const words = forClub(clubId)
  const [word, setWord] = useState('')
  const [writing, setWriting] = useState(false)
  const link = `${window.location.origin}${P.club(clubId)}`

  const { isFollowing, toggle, busy, signedIn } = useFollows()
  const following = isFollowing(clubId)
  /*
    팔로잉을 한 번 누르면 바로 끊겼습니다. 버튼이 화면 한가운데 있어 스치기만
    해도 소식이 끊겼고, 끊긴 줄도 몰랐습니다. 이제 한 번 더 묻습니다.
  */
  const [unfollowAsk, setUnfollowAsk] = useState(false)

  /*
    부원 가입 — 팔로우 옆에 나란히 둡니다.

    부원이면 버튼이 사라지고 이름 옆에 「부원」 딱지가 붙습니다. 눌러서 나가는 자리가 없습니다.
    나가기는 내 정보 → 「동아리에서 나가기」 한 곳에만 있고, 거기서
    동아리가 같이 닫히는지까지 보여 준 뒤에 나갑니다.
  */
  const seat = memberships.find((m) => m.clubId === clubId)
  const pendingJoin = useClubJoin()
  const joinPending = pendingJoin?.state === 'pending' && pendingJoin.clubId === clubId
  const [joining, setJoining] = useState(false)
  const [joinAsk, setJoinAsk] = useState(false)
  /** 교류 신청 자리 — 운영진으로 교류할지, 부원으로 들어갈지 고르는 시트 */
  const [choosing, setChoosing] = useState(false)

  /*
    교류는 **동아리 대 동아리**입니다. 보내는 쪽은 지금 보고 있는 내
    동아리(`bandy.lightui.activeClub`)이고, 그 동아리의 운영진일 때만
    신청할 수 있습니다. 둘 이상 운영하는 사람은 시트에서 고릅니다.
  */
  const sender = membership?.role === 'manager' ? membership : null
  const otherSeats = memberships.filter(
    (m) => m.role === 'manager' && m.clubId !== sender?.clubId,
  )
  const exchange = useExchange(sender?.clubId)
  const standing = standingWith(exchange, clubId)

  /**
   * 서버에 등록된 동아리를 먼저 봅니다.
   *
   * 적어 둔 아홉 곳만 알고 있었습니다. 그래서 실제로 등록한 동아리를
   * 누르면 「아직 밴디에 등록하지 않은 동아리예요」 가 떴습니다 — 등록한
   * 사람이 자기 동아리를 보고 그 말을 들었습니다.
   */
  /*
    팔로우한 뒤에도 「팔로워 0」 이었습니다. 서버는 페이지를 열 때 세어 주는데,
    누른 뒤에 다시 묻지 않았습니다. 누를 때마다 한 번 더 읽습니다.
  */
  /*
    전에는 팔로우를 누를 때마다 동아리 전체(부원 · 공연 · 교류 통계)를 다시
    받았습니다. 바뀌는 것은 팔로워 수 하나라 화면에서 ±1 만 합니다.
  */
  const [followDelta, setFollowDelta] = useState(0)
  const [peopleOf, setPeopleOf] = useState<'members' | 'followers' | null>(null)
  const load = useClubDetail(clubId)
  const c = load.state === 'found' ? load.club : DEMO ? clubFor(clubId) : undefined

  // 아직 물어보는 중입니다. 여기서 「등록 전」 이라고 말하면, 맞는 동아리도
  // 한 번은 없다고 했다가 뒤늦게 바뀝니다.
  if (load.state === 'loading' && !c) {
    return (
      <Phone>
        <TopBar title="동아리" />
        <div className="lui-body">
          <div className="s4-none">
            <p className="s4-none__body">불러오는 중…</p>
          </div>
        </div>
        <TabBar active="club" />
      </Phone>
    )
  }

  /*
    밴디에 아직 등록하지 않은 동아리.

    전에는 「아는 동아리면 운영진에게 알려 주세요」 로 끝났습니다. 보고 있는
    사람이 할 수 있는 일이 하나도 없는 화면이라, 아는 동아리를 찾아 들어온
    사람이 거기서 멈췄습니다.

    이을 길은 세 가지뿐이고 셋 다 이미 있는 길입니다 —

      내가 그 동아리 사람  → 등록 (이름·학교를 채워서 S1c 로)
      같이 공연한 동아리    → 등록 화면이 바로 열리는 링크를 보내기
      내 동아리 운영진      → 같이 선 공연을 우리 기록에 남기기 (S10)

    교류 신청(`clubConnections`)은 양쪽이 서버에 있어야 걸립니다. 없는
    동아리로는 못 보내니, 여기서 「연결했어요」 라고 말하지 않습니다.
  */
  if (!c) {
    // id 는 `slugify(`${학교}-${이름}`)` 입니다 — 알고 있는 값을 되돌려 씁니다
    const { school: idSchool, name: idName } = clubIdParts(clubId, getSession()?.school ?? '')
    const toRegister = P.clubPick(idSchool || getSession()?.school || undefined, idName || undefined)
    const registerLink = `${window.location.origin}${toRegister}`
    /* 운영 화면은 운영진만 열립니다 — 부원·관객에게 그 줄을 세우면 게이트를 만납니다 */
    const managesSome = memberships.some((m) => m.role === 'manager')

    return (
      <Phone>
        <TopBar title={idName || '동아리'} />
        <div className="lui-body">
          <div className="s4-none">
            <span className="s4-none__mark">
              <Icon name="search" size={22} />
            </span>
            <p className="s4-none__title">
              {idName ? `${idName}${topicParticle(idName)} ` : ''}
              {clubNotFound.title}
            </p>
            <p className="s4-none__body">{clubNotFound.body}</p>
          </div>

          <div className="s4-doors">
            <button type="button" className="lui-card s4-door" onClick={() => navigate(toRegister)}>
              <span className="s4-door__main">
                <span className="s4-door__title">우리 동아리입니다</span>
                <span className="s4-door__sub">
                  {idName
                    ? '이름과 학교가 입력된 상태로 열립니다 · 바로 내 동아리가 됩니다'
                    : '이름을 입력하면 바로 내 동아리가 됩니다'}
                </span>
              </span>
              <Icon name="chevron-right" size={18} className="s4-door__chev" />
            </button>

            <div className="lui-card s4-door s4-door--open">
              <span className="s4-door__main">
                <span className="s4-door__title">같이 공연한 동아리입니다</span>
                <span className="s4-door__sub">
                  등록 화면이 바로 열리는 링크입니다. 받은 사람이 이름을 다시 입력하지 않아도 됩니다.
                </span>
              </span>
              <span className="s4-door__acts">
                <button
                  type="button"
                  className="s4-door__act"
                  onClick={() =>
                    shareBySms(
                      `${idName || '우리 동아리'} 밴디에 등록하면 공연이랑 교류 기록이 여기 쌓여!`,
                      registerLink,
                    )
                  }
                >
                  문자로 보내기
                </button>
                <button
                  type="button"
                  className="s4-door__act"
                  onClick={async () => {
                    const r = await copyLink(registerLink)
                    setCopied(r === 'copied')
                  }}
                >
                  {copied ? '복사했습니다' : '링크 복사'}
                </button>
              </span>
            </div>

            {/* 「연결」 을 이 자리에서 걸 수는 없습니다. 대신 우리 쪽 기록은
                지금 남길 수 있고, 그건 상대가 등록하기를 기다리지 않습니다. */}
            {managesSome && (
              <button
                type="button"
                className="lui-card s4-door"
                onClick={() => navigate(P.showNew)}
              >
                <span className="s4-door__main">
                  <span className="s4-door__title">공동 공연 기록하기</span>
                  <span className="s4-door__sub">
                    포스터와 날짜를 올리시면 우리 동아리 페이지에 기록됩니다.
                  </span>
                </span>
                <Icon name="chevron-right" size={18} className="s4-door__chev" />
              </button>
            )}
          </div>
        </div>
        <div className="lui-bottombar">
          <Button variant="ghost" block onClick={() => navigate(P.search)}>
            {clubNotFound.cta}
          </Button>
        </div>
        <TabBar active="club" />
    </Phone>
    )
  }

  /* 서버에서 받은 것은 전부, 적어 둔 것은 하나뿐이라 그 하나 */
  const ahead = c.upcomingAll ?? (c.upcoming ? [c.upcoming] : [])

  /** 부원 가입 신청 — 버튼과 운영진의 선택 시트가 같이 씁니다 */
  const joinClub = () => {
    if (joinPending) return navigate(P.clubJoinSent)
    if (!hasAuthToken()) return navigate(P.start())
    const me = getSession()
    // 운영진은 신청함에서 실명을 보고 받습니다
    if (!me?.nickname?.trim() || !me?.realName?.trim()) return navigate(P.onboarding('club'))
    setJoinAsk(true)
  }
  const sendJoin = async () => {
    setJoinAsk(false)
    setJoining(true)
    const result = await rememberClubJoin({
      kind: 'join',
      clubId,
      clubName: c.name,
      school: clubIdParts(clubId, getSession()?.school ?? '').school,
    })
    setJoining(false)
    if (result === 'need_name') return navigate(P.onboarding('club'))
    navigate(P.clubJoinSent)
  }

  return (
    <Phone>
      <div className="lui-body">
        <div className={`s4__hero${c.cover ? '' : ' s4__hero--plain'}`}>
          {/* 표지가 없으면 img 를 아예 안 그립니다. src 를 빈 값으로 두면
              브라우저가 페이지를 한 번 더 받아 갑니다. */}
          {c.cover ? (
            <img src={c.cover} alt="" />
          ) : (
            <span className="s4__hero-mark" aria-hidden>
              {c.initial}
            </span>
          )}
          <button type="button" className="s4__round" onClick={() => goBack()} aria-label="뒤로">
            <Icon name="chevron-left" size={20} />
          </button>
          <div className="s4__hero-right">
            <MoreMenu
              className="s4__round"
              icon="share"
              label="공유하기"
              title="동아리 공유"
              items={[
                // 운영진이 공유를 누르는 까닭은 보통 「부원을 부르려고」 입니다
                ...(mySeat
                  ? [
                      {
                        label: '부원 초대하기',
                        sub: `참여 코드 ${mySeat.code}`,
                        onSelect: () => setInviting(true),
                      },
                    ]
                  : []),
                { label: '링크 복사', sub: link, onSelect: () => void copyLink(link) },
                {
                  label: '문자로 보내기',
                  onSelect: () => shareBySms(`${c.name} 동아리 구경해 봐!`, link),
                },
              ]}
            />
            <MoreMenu
              className="s4__round"
              items={[
                // 우리 동아리를 보고 있는 운영진에게는 관리로 가는 길을 먼저 둡니다
                ...(myClub
                  ? [
                      {
                        label: '동아리 꾸미기',
                        sub: '사진 · 소개 · 링크',
                        onSelect: () => enterOps(P.clubProfile),
                      },
                      {
                        label: '함께 공연할 팀 구하기',
                        sub: '모집 · 제안',
                        onSelect: () => enterOps(P.clubOps),
                      },
                      {
                        label: '운영',
                        sub: '입금 · 입장 · 정산',
                        onSelect: () => enterOps(P.console),
                      },
                      /*
                        교류 받은함으로 가는 길. 알림을 서버에서 받아 오는
                        길이 아직 없어서, 기다리는 신청 수를 여기에 적어
                        둡니다 — 들어와 보지 않으면 모를 자리였습니다.
                      */
                      {
                        label: '교류',
                        sub:
                          sender?.clubId === clubId && exchange.pendingReceived.length > 0
                            ? `받은 신청 ${exchange.pendingReceived.length}건`
                            : '다른 동아리와 교류 맺기',
                        onSelect: () => enterOps(P.connections),
                      },
                    ]
                  : // 동아리끼리 주고받는 대화는 아직 서버에 없습니다. 데모 밖에서
                    // 이 줄을 누르면 빈 화면이 열려서 뺍니다
                    DEMO
                    ? [{ label: '대화 열기', to: P.chat('melodic') }]
                    : []),
                {
                  label: '신고 · 차단',
                  danger: true,
                  onSelect: () => setReporting(true),
                },
              ]}
            />
          </div>
        </div>

        <div className="s4__body">
          <div className="s4__avatar">
            {/* 로고가 깨졌을 때 머리글자로 돌아가는 일을 Face 가 합니다 */}
            <Face initial={c.initial} src={c.logo} />
          </div>
          <div className="s4__gap-14" />
          <h1 className="s4__name">
            {c.name}
            {/* 들어 있으면 버튼 대신 딱지 — 눌러서 나가는 자리가 아닙니다 */}
            {seat && (
              <span className="lui-pill lui-pill--ink s4__seat">
                {seat.role === 'manager' ? '운영진' : '부원'}
              </span>
            )}
          </h1>
          <p className="s4__sub">
            {c.sub}
            {/* 학교 이름은 등록할 때 적은 글자일 뿐입니다. 그 학교 메일로
                확인된 동아리에만 딱지를 답니다 */}
            {c.verified && <span className="s4__verified">학교 인증</span>}
            {/* 학교를 적었지만 인증 전 — 빈 딱지로 구별합니다 */}
            {c.schoolUnverified && <span className="s4__verified s4__verified--off">학교 인증 전</span>}
          </p>
          {/* 가입 항목이 늘기 전에 만든 동아리 — 운영진에게만, 채울 곳으로 바로 */}
          {myClub && c.missing && c.missing.length > 0 && (
            <button type="button" className="lui-card s4-verify" onClick={() => enterOps(P.clubProfile)}>
              <span className="s4-verify__main">
                <b>동아리 정보 채우기</b>
                <span>{c.missing.join(' · ')} 항목이 비어 있습니다. 동아리 꾸미기에서 입력할 수 있습니다.</span>
              </span>
              <Icon name="chevron-right" size={16} className="s4-door__chev" />
            </button>
          )}
          {/* 인증은 운영진만 할 수 있어서, 이 줄도 운영진에게만 보입니다 */}
          {myClub && c.schoolUnverified && (
            <button type="button" className="lui-card s4-verify" onClick={() => enterOps(P.schoolVerify)}>
              <span className="s4-verify__main">
                <b>학교 메일로 인증하기</b>
                <span>
                  {c.schoolUnverified} 메일로 인증하면 이름 옆에 「학교 인증」 배지가 표시됩니다. 부원과
                  다른 동아리가 진짜 {c.schoolUnverified} 동아리인지 알아보고 찾기 쉬워집니다.
                </span>
              </span>
              <Icon name="chevron-right" size={16} className="s4-door__chev" />
            </button>
          )}
          {/* 한 줄 소개 — 이 동아리가 뭘 하는 곳인지 이름 바로 아래에서 읽힙니다 */}
          {c.tagline && <p className="s4__tagline">{c.tagline}</p>}
          {/* 적어 둔 링크만 그립니다. 서버가 주소를 통째로 두므로 그대로
              걸고, 글자로는 아이디만 보여 줍니다 */}
          {(c.instagram || c.youtube) && (
            <div className="s4__links">
              {c.instagram && (
                <a
                  className="s4__insta"
                  href={c.instagram}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <Icon name="instagram" size={15} />@{handleOf(c.instagram)}
                </a>
              )}
              {c.youtube && (
                <a
                  className="s4__insta"
                  href={c.youtube}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  유튜브
                </a>
              )}
            </div>
          )}

          <div className="s4__gap-26" />
          <div className="lui-card s4__stats">
            {c.stats.map((stat) =>
              /* 교류 동아리 수는 연결 지도(C1)로 들어가는 길입니다 */
              /*
                교류 동아리 수는 연결 지도(C1)로 들어가는 길입니다. 남의
                동아리 페이지에서는 누르는 길을 두지 않습니다 — C1 은 우리
                동아리의 받은함이라, 눌러도 저 동아리 것이 안 나옵니다.
              */
              stat.k === '부원' || stat.k === '팔로워' || stat.k === '공연' ? (
                /* 누구나 눌러 봅니다 — 부원 · 팔로워는 명단, 공연은 공연 목록으로 */
                <button
                  key={stat.k}
                  type="button"
                  className="s4__stat s4__stat--link"
                  onClick={() =>
                    stat.k === '공연'
                      ? document.getElementById('s4-shows')?.scrollIntoView({ behavior: 'smooth' })
                      : setPeopleOf(stat.k === '팔로워' ? 'followers' : 'members')
                  }
                >
                  <span className="s4__stat-k">{stat.k}</span>
                  <span className="s4__stat-v">
                    {stat.k === '팔로워' && followDelta && /^\d+$/.test(stat.v)
                      ? String(Math.max(0, Number(stat.v) + followDelta))
                      : stat.v}
                  </span>
                </button>
              ) : stat.k === '교류 동아리' && myClub ? (
                <button
                  key={stat.k}
                  type="button"
                  className="s4__stat s4__stat--link"
                  onClick={() => enterOps(P.connections)}
                >
                  <span className="s4__stat-k">{stat.k}</span>
                  <span className="s4__stat-v">{stat.v}</span>
                </button>
              ) : (
                <div key={stat.k} className="s4__stat">
                  <span className="s4__stat-k">{stat.k}</span>
                  <span className="s4__stat-v">{stat.v}</span>
                </div>
              ),
            )}
          </div>

          <div className="s4__gap-14" />
          <div className="s4__actions">
            <Button
              variant={following ? 'ghost' : 'primary'}
              aria-pressed={following}
              disabled={busy === clubId}
              onClick={() => {
                // 화면 안에서만 색이 바뀌고 있었습니다. 나갔다 오면 없었고,
                // 눌린 적이 없는 것과 구별이 안 됐습니다.
                if (!signedIn) {
                  navigate(P.start())
                  return
                }
                if (following) {
                  setUnfollowAsk(true)
                  return
                }
                void toggle(clubId, c.name).then((r) => r.ok && setFollowDelta((n) => n + (following ? -1 : 1)))
              }}
            >
              {following ? '팔로잉 ✓' : '팔로우'}
            </Button>
            {/* 교류 신청 버튼이 서는 운영진 자리에는 세우지 않습니다 — 버튼이 셋이 됩니다 */}
            {!seat && !(manages && !myClub && sender) && (
              <Button
                variant={joinPending ? 'ghost' : 'primary'}
                disabled={joining}
                onClick={joinClub}
              >
                {joinPending ? '신청 보냄' : joining ? '보내는 중…' : '부원 가입 신청'}
              </Button>
            )}
            {/*
              교류 신청 — 운영진 일이고, 우리 동아리에게 걸 일은 없습니다.

              전에는 대화 화면으로 보냈습니다. 거기에는 보낼 자리가 없어서
              누른 사람이 할 수 있는 일이 없었습니다. 지금은 서버의
              `clubConnections` 에 실제로 신청이 남습니다.
            */}
            {manages && !myClub && sender && (
              <Button
                variant="ghost"
                disabled={standing.kind === 'sent' || exchange.busy !== null}
                onClick={() => {
                  if (standing.kind === 'connected' || standing.kind === 'incoming') {
                    navigate(P.connections)
                    return
                  }
                  // 이미 이 동아리 부원이면 고를 것이 교류 하나입니다
                  if (seat) return setAsking(true)
                  setChoosing(true)
                }}
              >
                {standing.kind === 'connected'
                  ? '교류 중'
                  : standing.kind === 'sent'
                    ? '신청 보냈습니다'
                    : standing.kind === 'incoming'
                      ? '받은 신청 보기'
                      : seat
                        ? '교류 신청'
                        : '교류 · 가입 신청'}
              </Button>
            )}
          </div>
          {/* 왜 그 글자인지를 한 줄로 — 누른 사람이 다음에 무엇을 할지 알게 */}
          {manages && !myClub && sender && standing.kind !== 'none' && (
            <p className="s4__standing">
              {standing.kind === 'connected'
                ? `${sender.clubName}과 교류 중입니다.`
                : standing.kind === 'sent'
                  ? `${sender.clubName} 이름으로 신청을 보냈고, 응답을 기다리고 있습니다.`
                  : standing.kind === 'incoming'
                    ? `${c.name}이 ${sender.clubName}에 교류를 신청했습니다.`
                    : '지난 신청은 수락되지 않았습니다. 다시 신청할 수 있습니다.'}
            </p>
          )}

          {/* 소개를 아직 안 적은 동아리에 머리글만 떠 있었습니다 */}
          {c.about ? (
            <>
              <div className="s4__gap-26" />
              <SectionHeader title="소개" />
              <p className="s4__about">{c.about}</p>
            </>
          ) : null}

          {/*
            소식 — 이 동아리의 한마디.

            전에는 동아리 탭에서 적었습니다. 거기는 여러 동아리를 한꺼번에
            보여 주는 자리라, 적으면 어느 동아리 이름으로 나가는지 화면이
            말해 줄 수가 없었습니다. 여기서는 이 페이지가 곧 이 동아리라
            헷갈릴 자리가 없습니다.

            들어 있는 사람에게만 칸이 보입니다. 올린 것은 누구나 읽습니다.
          */}
          {(mySeat || words.length > 0) && (
            <>
              <div className="s4__gap-26" />
              <SectionHeader title="소식" aside={words.length ? String(words.length) : undefined} />
              {/*
                말풍선을 올린 동그라미.

                네모난 입력칸을 두면 「글을 쓰라」 는 뜻이 되고, 그러면
                아무도 안 씁니다. 동아리 얼굴 위에 말풍선 하나만 띄워 두면
                한 줄이면 된다는 게 보입니다.

                누르기 전에는 입력칸을 안 그립니다 — 화면에 깜빡이는 칸이
                있으면 지금 뭔가 적어야 할 것 같습니다.
              */}
              {mySeat && (
                <div className="s4-note">
                  <button
                    type="button"
                    className="s4-note__hit"
                    onClick={() => setWriting(true)}
                    aria-label="한마디 남기기"
                  >
                    <span
                      className={`s4-note__bubble${words[0] && !writing ? '' : ' s4-note__bubble--empty'}`}
                    >
                      {words[0] && !writing ? words[0].text : '한마디 남기기'}
                    </span>
                    <span className="s4-note__avatar">{mySeat.clubName.slice(0, 1)}</span>
                  </button>

                  {writing && (
                    <div className="s4-note__write">
                      <input
                        className="s4-note__input"
                        autoFocus
                        value={word}
                        onChange={(e) => setWord(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && word.trim()) {
                            post(word, mySeat)
                            setWord('')
                            setWriting(false)
                          }
                          if (e.key === 'Escape') {
                            setWord('')
                            setWriting(false)
                          }
                        }}
                        placeholder="오늘 합주 끝, 셋리스트 올림…"
                        maxLength={WORD_MAX}
                      />
                      <button
                        type="button"
                        className="s4-note__go"
                        disabled={!word.trim()}
                        onClick={() => {
                          post(word, mySeat)
                          setWord('')
                          setWriting(false)
                        }}
                      >
                        올리기
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* 맨 앞 한 줄은 말풍선이 이미 들고 있습니다 */}
              {words.slice(mySeat && words[0] && !writing ? 1 : 0).map((w) => (
                <div key={w.id} className="s4__word">
                  <p className="s4__word-text">{w.text}</p>
                  <span className="s4__word-at">{agoText(w.at)}</span>
                </div>
              ))}
            </>
          )}

          {/* 대표 영상. 유튜브를 끼워 넣지 않고 썸네일만 그립니다 — 끼워
              넣으면 이 화면을 연 사람이 전부 유튜브에 기록됩니다. 누르면
              유튜브로 나갑니다. */}
          {c.videos && c.videos.length > 0 && (
            <>
              <div className="s4__gap-26" />
              <SectionHeader title="대표 영상" aside={String(c.videos.length)} />
              <div className="s4__videos">
                {c.videos.map((v) => (
                  <a
                    key={v.id}
                    className="s4-video"
                    href={`https://www.youtube.com/watch?v=${v.id}`}
                    target="_blank"
                    rel="noreferrer noopener"
                  >
                    <span className="s4-video__thumb">
                      <img src={`https://i.ytimg.com/vi/${v.id}/hqdefault.jpg`} alt="" loading="lazy" />
                      <span className="s4-video__play" aria-hidden>▶</span>
                    </span>
                    {v.title && <span className="s4-video__title">{v.title}</span>}
                  </a>
                ))}
              </div>
            </>
          )}

          {/*
            교류 동아리 — 수락된 연결만 올라옵니다.

            위의 「교류 동아리」 숫자가 세던 것이 여기 있습니다. 숫자만
            있던 동안에는 셋이라고 적혀도 어느 동아리인지 볼 길이
            없었습니다.
          */}
          {c.connected && c.connected.length > 0 && (
            <>
              <div className="s4__gap-26" />
              <SectionHeader title="교류 동아리" aside={String(c.connected.length)} />
              <div className="lui-card s4__connected">
                {c.connected.map((peer) => (
                  <ListRow
                    key={peer.id}
                    avatar={<Face initial={peer.initial} src={peer.logo} />}
                    title={peer.name}
                    sub={
                      peer.shared ? (
                        <>
                          {peer.sub}
                          <span className="s4__peer-note">
                            {peer.shared.showCount > 0
                              ? `함께 한 공연 ${peer.shared.showCount}번 · ${peer.shared.shows.slice(0, 2).join(', ')}`
                              : '함께 한 공연은 아직 없습니다'}
                          </span>
                          <span className="s4__peer-note">
                            {peer.name} 부원이 보러 온 횟수 {peer.shared.visits}번 · 보러 간 횟수{' '}
                            {peer.shared.visitsBack}번
                          </span>
                        </>
                      ) : (
                        peer.sub
                      )
                    }
                    chevron
                    onClick={() => navigate(P.club(peer.id))}
                  />
                ))}
              </div>
            </>
          )}

          {/*
            다가오는 공연을 **전부** 세웁니다.

            전에는 머리글이 1 또는 0 만 적고 줄도 하나만 그렸습니다. 공연
            셋을 올린 동아리도 「1」 이었고, 나머지 둘은 동아리 페이지에
            없는 공연이 됐습니다. 센 수와 그린 줄이 늘 같아야 합니다.

            id 가 없는 줄은 누르지 않습니다 — 적어 둔 공연에는 id 가 없고,
            전에는 그 자리에서 `glow` 로 떨어져 남의 공연이 열렸습니다.
          */}
          <div className="s4__gap-26" id="s4-shows" />
          {/*
            이 동아리 운영진에게는 머리글 오른쪽이 「+ 공연 만들기」 입니다. 공연을
            만들려면 운영 탭으로 가서 맨 아래 버튼을 찾아야 했는데, 공연이 보이는
            자리에서 바로 만드는 쪽이 찾기 쉽습니다. 동아리를 둘 운영하면 보고 있는
            이 동아리로 바꾼 뒤에 엽니다 — 다른 동아리 이름으로 만들어지지 않게.
          */}
          {myClub ? (
            <SectionHeader
              title={`다가오는 공연 ${ahead.length}`}
              aside="+ 공연 만들기"
              onAside={() => {
                switchMembership(clubId)
                navigate(P.showNew)
              }}
            />
          ) : (
            <SectionHeader title="다가오는 공연" aside={String(ahead.length)} />
          )}
          <div className="lui-card s4__upcoming">
            {ahead.length === 0 && (
              <p className="s4__empty">
                {myClub
                  ? '예정된 공연이 아직 없습니다. 「+ 공연 만들기」 를 누르시면 여기에 표시됩니다.'
                  : '예정된 공연이 아직 없습니다.'}
              </p>
            )}
            {ahead.map((show) => (
              <ListRow
                key={show.id ?? show.title}
                avatar={
                  show.thumb ? (
                    <img src={show.thumb} alt="" />
                  ) : (
                    <span className="s4__noposter" aria-hidden />
                  )
                }
                title={show.title}
                sub={show.sub}
                chevron={Boolean(show.id)}
                onClick={show.id ? () => navigate(P.show(show.id as string)) : undefined}
              />
            ))}
          </div>

          {/*
            머리글에 `pastCount` 를 적고 있었습니다. 그건 **전체 수**인데
            목록은 여섯 개까지만 그립니다 — 「지난 공연 7」 아래에 둘만
            서 있었습니다. 센 수는 그린 줄과 같게 두고, 더 있으면 아래
            한 줄로 말합니다.
          */}
          <div className="s4__gap-26" />
          <SectionHeader title="지난 공연" aside={String(c.pastCount || c.past.length)} />
          <div className="lui-card s4__past">
            {/*
              갓 들어온 동아리의 이 칸은 비어 있습니다. 보던 사람에게는
              활동이 없는 동아리로 읽히는데, 그동안 해 온 공연이 없어서가
              아니라 **적어 둘 데가 없어서** 비어 있었습니다.

              운영진에게는 여기서 올리는 길을 둡니다. 부원·관객에게는
              길이 없으니 그대로 「없어요」 입니다.
            */}
            {c.past.length === 0 &&
              (myClub ? (
                <button
                  type="button"
                  className="s4-pastnew"
                  onClick={() => enterOps(P.showPast)}
                >
                  <span className="s4-pastnew__main">
                    <span className="s4-pastnew__title">지난 공연을 올려 두세요</span>
                    <span className="s4-pastnew__sub">
                      제목 · 날짜 · 공연장 · 포스터 · 셋리스트만 입력하시면 이 페이지에 기록됩니다.
                      예매는 열리지 않습니다.
                    </span>
                  </span>
                  <Icon name="chevron-right" size={18} className="s4-pastnew__chev" />
                </button>
              ) : (
                <p className="s4__empty">아직 올라온 공연 기록이 없습니다.</p>
              ))}
            {(allPast ? c.past : c.past.slice(0, 6)).map((show) => (
              <ListRow
                key={show.id ?? show.title}
                avatar={
                  show.thumb ? (
                    <img src={show.thumb} alt="" />
                  ) : (
                    <span className="s4__noposter" aria-hidden />
                  )
                }
                title={show.title}
                sub={show.sub}
                chevron
                onClick={() => show.id && navigate(P.show(show.id))}
              />
            ))}
            {!allPast && c.past.length > 6 && (
              <button type="button" className="s4__more" onClick={() => setAllPast(true)}>
                더보기
              </button>
            )}
          </div>
        </div>
      </div>
      <TabBar active="club" />
      <ReportMenu
        kind="club"
        targetId={`club:${c.name}`}
        targetName={c.name}
        openedFromOutside={reporting}
        onOutsideClose={() => setReporting(false)}
      />
      <Sheet open={choosing} title={`${c.name}에 무엇을 신청할까요?`} onClose={() => setChoosing(false)}>
        <div className="s4-choose">
          <button
            type="button"
            className="lui-card s4-choose__row"
            onClick={() => {
              setChoosing(false)
              setAsking(true)
            }}
          >
            <b>운영진으로 교류 신청</b>
            <span>{sender ? `${sender.clubName} 이름으로 보냅니다. 상대가 수락하면 교류 동아리가 됩니다.` : ''}</span>
          </button>
          <button
            type="button"
            className="lui-card s4-choose__row"
            disabled={joining}
            onClick={() => {
              setChoosing(false)
              joinClub()
            }}
          >
            <b>{joinPending ? '부원 신청 보냄' : '부원으로 가입 신청'}</b>
            <span>
              {joinPending
                ? '운영진의 승인을 기다리고 있습니다.'
                : `본인이 ${c.name} 부원으로 가입합니다. 운영진이 실명을 확인하고 승인합니다.`}
            </span>
          </button>
        </div>
      </Sheet>
      <JoinAskSheet
        clubName={joinAsk ? c.name : ''}
        onClose={() => setJoinAsk(false)}
        onSend={() => void sendJoin()}
      />
      <Sheet open={unfollowAsk} title={`${c.name} 팔로우를 취소할까요?`} onClose={() => setUnfollowAsk(false)}>
        <p className="lui-menu__note">취소하면 이 동아리의 소식이 동아리 탭에 표시되지 않습니다.</p>
        <Button block onClick={() => setUnfollowAsk(false)}>
          계속 팔로우하기
        </Button>
        <button
          type="button"
          className="s4-unfollow"
          onClick={() => {
            setUnfollowAsk(false)
            void toggle(clubId, c.name).then((r) => r.ok && setFollowDelta((n) => n + (following ? -1 : 1)))
          }}
        >
          팔로우 취소
        </button>
      </Sheet>
      {sender && !myClub && (
        <ExchangeSheet
          open={asking}
          from={sender}
          alsoManages={otherSeats}
          onSwitchFrom={(id) => switchMembership(id)}
          toClubName={c.name}
          sending={exchange.busy !== null}
          error={exchange.error}
          onSend={(message, shared) => exchange.request(clubId, message, undefined, shared)}
          onClose={() => {
            exchange.clearError()
            setAsking(false)
          }}
        />
      )}
      {mySeat && (
        <InviteSheet
          clubId={mySeat.clubId}
          clubName={mySeat.clubName}
          code={mySeat.code}
          open={inviting}
          onClose={() => setInviting(false)}
        />
      )}
      <PeopleSheet clubId={clubId} kind={peopleOf} onClose={() => setPeopleOf(null)} />
    </Phone>
  )
}

export default S4Club
