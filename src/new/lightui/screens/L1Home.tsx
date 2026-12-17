import { useNavigate, useSearchParams } from 'react-router-dom'
import { useNoticeFeed } from '../notifications/feed.ts'
import OtherClubJoins from '../auth/OtherClubJoins.tsx'
import AddToHome from '../install/AddToHome.tsx'
import PushAsk from '../push/PushAsk.tsx'
import RealNameAsk from '../auth/RealNameAsk.tsx'
import Phone from '../components/Phone.tsx'
import TabBar from '../components/TabBar.tsx'
import SectionHeader from '../components/SectionHeader.tsx'
import ListRow from '../components/ListRow.tsx'
import Icon from '../components/Icon.tsx'
import Logo from '../components/Logo.tsx'
import RadarMap from '../components/RadarMap.tsx'
import CountUp from '../components/CountUp.tsx'
import MapPanel from '../browse/MapPanel.tsx'
import CalendarPanel from '../browse/CalendarPanel.tsx'
import { P } from '../paths.ts'
import { useLikes } from '../likes.ts'
import { weekShows, nearby } from '../../mocks/bandyLight.ts'
import { usePublicShows, thisWeek, upcoming, shortDate } from '../shows/publicShows.ts'
import { DEMO } from '../demo.ts'
import { useMembership } from '../auth/membership.ts'
import OpsStrip from '../clubs/OpsStrip.tsx'
import { useClubDirectoryLoad } from '../clubs/directory.ts'
import './L1Home.css'

/**
 * 둘러보기 — Figma 181:2 (L1)
 *
 * 목록 · 지도 · 달력은 같은 공연을 보는 세 방식이라 한 화면에 모았습니다.
 * 예전에는 지도가 탭 하나를 차지하고 달력은 홈에서 한 번 더 들어가야 했습니다.
 * 어떤 보기인지는 `?view=` 에 남아 뒤로가기로 돌아올 수 있습니다.
 */
type View = 'list' | 'map' | 'calendar'

const VIEWS: { key: View; label: string }[] = [
  { key: 'list', label: '목록' },
  { key: 'map', label: '지도' },
  { key: 'calendar', label: '달력' },
]

const L1Home = () => {
  const navigate = useNavigate()

  /**
   * 공연은 서버에서 읽습니다.
   *
   * 적어 둔 공연(`mocks/bandyLight.ts`)만 보고 있었습니다. 데모를 끄면 빈
   * 배열이라, 동아리가 공연을 올려도 홈에는 늘 「이번 주엔 열리는 공연이
   * 없어요」 였습니다. 서버의 `list` 는 진작 전체를 주고 있었습니다.
   */
  const feed = usePublicShows()
  const runsClub = useMembership().membership?.role === 'manager'
  /*
    이번 주에 공연이 있으면 그것을, 없으면 가장 가까운 공연 다섯을 보여
    줍니다. 「이번 주엔 없어요」 로 끝내면 2주 뒤 공연이 올라와 있어도
    홈이 비어 보였습니다. 제목도 같이 바뀝니다 (아래 `soon`).
  */
  const week = thisWeek(feed.shows)
  const soon = week.length === 0
  const live = (soon ? upcoming(feed.shows).slice(0, 5) : week).map((s) => ({
    id: s.id,
    genre: s.clubName,
    title: s.title,
    venue: s.venueName,
    date: shortDate(s.startsAt),
    poster: s.poster,
  }))
  const shows = DEMO ? weekShows : live
  /*
    「주변 밴드 12팀 · 공연 5개」 는 센 값이 아니라 적어 둔 값이었습니다.
    서울 어디에서 열어도 같은 숫자가 떴습니다. 이제는 올라온 공연을 세고,
    그 공연을 여는 동아리를 셉니다 — 거리는 아직 못 재니 「주변」 이 아니라
    올라온 전부입니다.
  */
  /*
    밴드 수는 공연을 올린 동아리만 셌습니다. 갓 가입한 밴드는 공연이 없어서
    빠졌습니다. 등록된 밴드 동아리(갈래를 안 적은 곳 포함)와 공연을 올린
    동아리를 합쳐 셉니다.
  */
  const { clubs: directory, loading: dirLoading } = useClubDirectoryLoad(undefined, DEMO)
  const bandIds = new Set([
    ...directory.filter((c) => !c.category || c.category === 'band').map((c) => c.id),
    ...feed.shows.map((s) => s.clubId).filter((id): id is string => Boolean(id)),
  ])
  const near = DEMO
    ? nearby
    : {
        bands: bandIds.size,
        shows: feed.shows.length,
        sub:
          feed.state === 'loading'
            ? '불러오는 중…'
            : feed.shows.length > 0
              ? '지도에서 어디서 열리는지 볼 수 있습니다.'
              : '아직 등록된 공연이 없습니다.',
      }
  /*
    숫자는 공연 목록을 받는 대로 올립니다. 전에는 레이더가 한 바퀴 다 돌 때까지
    기다렸다가 올려서, 이미 아는 숫자를 몇 초 뒤에야 보여 줬습니다. 레이더는
    그대로 돌고, 정보는 먼저 나옵니다.
  */
  const counted = DEMO || (feed.state !== 'loading' && !dirLoading)
  const { isLiked, toggleLike } = useLikes()
  const { unreadCount, newMembers } = useNoticeFeed()
  const runsAny = useMembership().memberships.some((m) => m.role === 'manager')
  const [params, setParams] = useSearchParams()

  const asked = params.get('view') as View | null
  const view: View = VIEWS.some((v) => v.key === asked) ? (asked as View) : 'list'

  const goView = (next: View) => {
    const q = new URLSearchParams(params)
    if (next === 'list') q.delete('view')
    else q.set('view', next)
    setParams(q)
  }

  const switcher = (
    <div className="l1__views" role="tablist" aria-label="보기">
      {VIEWS.map((v) => (
        <button
          key={v.key}
          type="button"
          role="tab"
          aria-selected={v.key === view}
          className={`l1-view${v.key === view ? ' l1-view--on' : ''}`}
          onClick={() => goView(v.key)}
        >
          {v.label}
        </button>
      ))}
    </div>
  )

  const head = (
    <div className="l1__top">
      {/* 로고는 홈으로 — 지도·달력 보기에 있거나 아래로 내려왔을 때 처음으로 */}
      <button
        type="button"
        className="l1__logo-btn"
        aria-label="홈으로"
        onClick={() => {
          navigate(P.home, { replace: true })
          window.scrollTo({ top: 0, behavior: 'smooth' })
          document.querySelector('.lui-body')?.scrollTo({ top: 0, behavior: 'smooth' })
        }}
      >
        <Logo className="l1__logo" alt="BANDY" />
      </button>
      {/* 규칙 3 — 사진 위가 아니라 원형 배경 없이 아이콘만 */}
      <button
        type="button"
        className="l1__bell"
        onClick={() => navigate(P.notifications)}
        aria-label={unreadCount > 0 ? `알림 ${unreadCount}개` : '알림'}
      >
        <Icon name="bell" size={18} />
        {/* 알림 탭을 내리면서 여기가 알림으로 가는 하나뿐인 길이 됐습니다 */}
        {unreadCount > 0 && (
          <span className="l1__bell-n" aria-hidden="true">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>
    </div>
  )

  if (view !== 'list') {
    return (
      <Phone>
        <div className="l1__chrome">
          <div className="l1">{head}</div>
          {switcher}
        </div>
        {view === 'map' ? <MapPanel /> : <CalendarPanel />}
        <TabBar active="home" />
      </Phone>
    )
  }

  return (
    <Phone>
      <div className="lui-body">
        <div className="l1">
          {head}
          {switcher}

          {/* 참여 신청이 기다리고 있으면 홈 맨 위에서 알립니다 */}
          <OtherClubJoins all onOpen={() => navigate(P.joinRequests)} />

          {/*
            새로 들어온 부원 — 다른 운영진이 받아 준 사람도 여기서 압니다. 알림을
            열어 보면 사라집니다.
          */}
          {newMembers.length > 0 && (
            <div className="ocj">
              <button type="button" className="ocj__row" onClick={() => navigate(P.notifications)}>
                <span className="ocj__main">
                  <span className="ocj__title">새로 가입한 부원 {newMembers.length}명</span>
                  <span className="ocj__sub">
                    {newMembers
                      .slice(0, 3)
                      .map((m) => m.title.replace('님이 부원이 되었습니다', ''))
                      .join(' · ')}
                    {newMembers.length > 3 ? ` 외 ${newMembers.length - 3}명` : ''}
                  </span>
                </span>
                <span className="ocj__go">보기</span>
              </button>
            </div>
          )}

          {/* 실명을 받기 전에 가입한 사람에게 — 적을 때까지 보입니다 */}
          <RealNameAsk />

          {/* 아직 홈 화면에 추가하지 않은 휴대폰에만 — 추가하는 방법을 알려 줍니다 */}
          <AddToHome banner />

          {/* 참여 신청을 폰 알림으로 — 켤 수 있는 기기의 운영진에게만 묻습니다 */}
          <PushAsk manager={runsAny} />

          {/* 운영진에게만, 할 일이 있을 때만 — 입금 확인과 입장이 홈에서
              세 번 눌러야 나왔습니다 */}
          {runsClub && <OpsStrip />}

          <h1 className="l1__heading">
            오늘은 어떤
            <br />
            밴드와 연결할까요?
          </h1>

          {/* 공연을 찾을 길이 「이번 주」 줄과 달력뿐이었습니다. 검색 화면은 공연도 찾습니다 */}
          <button type="button" className="l1__search" onClick={() => navigate(P.search)}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden>
              <circle cx="11" cy="11" r="7" stroke="currentColor" strokeWidth="2" />
              <path d="M20 20l-3.5-3.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
            공연 · 동아리 · 공연장 찾기
          </button>

          {/* 이번 주만 보여 주면 다음 달 공연을 찾을 곳이 없습니다 */}
          <SectionHeader
            title={!DEMO && soon && live.length > 0 ? '곧 열리는 공연' : '이번 주 공연'}
            aside="달력으로"
            onAside={() => goView('calendar')}
          />

          <div className="l1__shows">
            {/* 적어 둔 공연은 데모에서만 섭니다 (`lightui/demo.ts`).
                보고 눌러 예매하면 있지도 않은 공연의 티켓이 생깁니다. */}
            {shows.length === 0 && (
              <p className="l1__none">
                {/* 못 읽었을 때 「없어요」 라고 하면 거짓말이 됩니다 */}
                {feed.state === 'loading'
                  ? '불러오는 중…'
                  : feed.state === 'failed'
                    ? '공연을 불러오지 못했습니다. 잠시 뒤 다시 열어 주세요.'
                    : feed.shows.length > 0
                      ? '예정된 공연이 없습니다. 지난 공연은 달력에서 볼 수 있습니다.'
                      : '아직 올라온 공연이 없습니다.'}
              </p>
            )}
            {shows.map((show) => (
              /* 하트가 카드 버튼 안에 있으면 눌러도 카드가 열립니다 —
                 카드를 div 로 두고 둘을 따로 둡니다 */
              <div key={show.id} className="l1-show">
                <button
                  type="button"
                  className="l1-show__hit"
                  onClick={() => navigate(P.show(show.id))}
                >
                  <span className="l1-show__poster">
                    {show.poster && <img src={show.poster} alt="" />}
                  </span>
                  <span className="l1-show__meta">
                    <span className="lui-pill">{show.genre}</span>
                    <span className="l1-show__name">{show.title}</span>
                    <span className="l1-show__where">
                      {show.venue} · {show.date}
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  className={`l1-show__like${isLiked(show.id) ? ' l1-show__like--on' : ''}`}
                  aria-label={`${show.title} 찜하기`}
                  aria-pressed={isLiked(show.id)}
                  onClick={() => toggleLike(show.id)}
                >
                  <Icon name="heart" size={18} />
                </button>
              </div>
            ))}
          </div>

          <div className="l1__gap" />

          <SectionHeader title="내 주변" aside="지도로 보기" onAside={() => goView('map')} />

          <div className="lui-card l1__map">
            <RadarMap className="l1__map-canvas" pins={near.shows > 0} />
            {/* PC 에서만 지도 옆에 서는 목록 — 넓은 화면에서 소개 카드 한 장만 두면
                한 번 더 눌러야 공연이 보입니다. 모바일에서는 CSS 로 숨깁니다 */}
            <ul className="l1-near">
              {shows.length === 0 && <li className="l1-near__none">예정된 공연이 없습니다.</li>}
              {shows.slice(0, 6).map((show) => (
                <li key={show.id}>
                  <button type="button" className="l1-near__row" onClick={() => navigate(P.show(show.id))}>
                    <span className="l1-near__thumb">{show.poster && <img src={show.poster} alt="" />}</span>
                    <span className="l1-near__main">
                      <span className="l1-near__title">{show.title}</span>
                      <span className="l1-near__sub">
                        {show.venue} · {show.date}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            <ListRow
              className="l1__map-row"
              title={
                <>
                  주변 밴드 <CountUp to={near.bands} run={counted} />팀 · 공연{' '}
                  <CountUp to={near.shows} run={counted} />개
                </>
              }
              sub={near.sub}
              chevron
              onClick={() => goView('map')}
            />
          </div>
        </div>
      </div>
      <TabBar active="home" />
    </Phone>
  )
}

export default L1Home
