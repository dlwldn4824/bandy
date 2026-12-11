import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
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
import { DEMO } from '../demo.ts'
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
   * 적어 둔 공연과 주변 숫자는 **데모에서만** 씁니다.
   *
   * 「주변 밴드 12팀 · 공연 5개」 는 센 값이 아니라 적어 둔 값이었습니다.
   * 서울 어디에서 열어도 같은 숫자가 떴습니다. 공연을 서버에서 읽어 오는
   * 길이 아직 없어서, 지금은 비어 있는 게 사실입니다.
   */
  const shows = DEMO ? weekShows : []
  const near = DEMO ? nearby : { bands: 0, shows: 0, sub: '아직 등록된 공연이 없어요.' }
  // 레이더 스윕이 끝나면 아래 줄의 숫자가 올라갑니다
  const [counted, setCounted] = useState(false)
  const { isLiked, toggleLike } = useLikes()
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
      <Logo className="l1__logo" alt="BANDY" />
      {/* 규칙 3 — 사진 위가 아니라 원형 배경 없이 아이콘만 */}
      <button
        type="button"
        className="l1__bell"
        onClick={() => navigate(P.notifications)}
        aria-label="알림"
      >
        <Icon name="bell" size={18} />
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

          <h1 className="l1__heading">
            오늘은 어떤
            <br />
            밴드와 연결할까요?
          </h1>

          {/* 이번 주만 보여 주면 다음 달 공연을 찾을 곳이 없습니다 */}
          <SectionHeader
            title="이번 주 열리는 행사"
            aside="달력으로"
            onAside={() => goView('calendar')}
          />

          <div className="l1__shows">
            {/* 적어 둔 공연은 데모에서만 섭니다 (`lightui/demo.ts`).
                보고 눌러 예매하면 있지도 않은 공연의 티켓이 생깁니다. */}
            {shows.length === 0 && (
              <p className="l1__none">
                이번 주에 열리는 공연이 아직 없어요. 동아리가 공연을 올리면 여기에 섭니다.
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
            <RadarMap className="l1__map-canvas" onDone={() => setCounted(true)} />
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
