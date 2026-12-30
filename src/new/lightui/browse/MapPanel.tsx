import { useCallback, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import SectionHeader from '../components/SectionHeader.tsx'
import ShowMap from '../components/ShowMap.tsx'
import Icon from '../components/Icon.tsx'
import { P } from '../paths.ts'
import {
  mapShows as demoShows,
  mapHome,
  myLocation,
  mapFilters,
  type MapShow,
} from '../../mocks/bandyLight.ts'
import { DEMO } from '../demo.ts'

import { usePublicShows, toBrowseShow } from '../shows/publicShows.ts'
import './MapPanel.css'

/**
 * 둘러보기의 「지도」 칸 — Figma 205:2 (S2)
 *
 * 탭 하나를 차지하고 있었는데, 목록·달력과 같은 공연을 보는 방식일 뿐이라
 * 둘러보기 안으로 접었습니다. 이 파일은 그 한 칸을 그리는 조각입니다.
 *
 * 지도만 Figma 의 점·레이더 일러스트 대신 실제 지도(Leaflet + OpenStreetMap)를 씁니다.
 * 지도를 움직이면 아래 시트의 「이 지역 공연 N개」 가 화면 안에 들어온 공연으로 바뀝니다 —
 * 노원에서 신촌·홍대로, 다시 부산으로 옮겨 가며 볼 수 있습니다.
 */
const MapPanel = () => {
  const navigate = useNavigate()
  const [filter, setFilter] = useState(mapFilters[0])
  /*
    적어 둔 공연을 조건 없이 핀으로 꽂고 있었습니다. 운영에서 열면
    노원 한복판에 있지도 않은 공연이 떠 있었고, 눌러서 예매까지 갔습니다.

    이제 서버 공연을 읽되 **좌표가 없는 것은 핀으로 꽂지 않습니다.**
    서버는 공연장 이름과 주소만 들고 있고 좌표는 없습니다. 아무 데나
    꽂으면 그걸 보고 찾아간 사람이 공연장 아닌 곳에 서 있게 됩니다.
    아래 목록에는 전부 나오니 눌러서 공연을 볼 수는 있습니다.
  */
  const feed = usePublicShows()
  // useMemo 로 묶습니다 — 안 묶으면 그릴 때마다 새 배열이라 아래 의존 목록에 못 넣습니다
  const mapShows: MapShow[] = useMemo(
    () => (DEMO ? demoShows : feed.shows.map((s) => toBrowseShow(s))),
    [feed.shows],
  )
  const [visible, setVisible] = useState<MapShow[]>([])
  const [selected, setSelected] = useState<string | undefined>()

  // 칩은 핀과 아래 목록을 함께 거릅니다 — 선택 표시만 바뀌면 누른 뜻이 없습니다
  const filtered = useMemo(() => {
    switch (filter) {
      case '오늘':
        return mapShows.filter((s) => s.when === 'today')
      case '이번 주':
        return mapShows.filter((s) => s.when === 'today' || s.when === 'week')
      case '무료':
        return mapShows.filter((s) => s.free)
      case '전체':
        return mapShows
      default:
        return mapShows.filter((s) => s.genre === filter)
    }
  }, [filter, mapShows])

  // 좌표가 있는 것만 핀으로 꽂습니다 — 0,0 은 아프리카 앞바다입니다
  const pinned = useMemo(() => filtered.filter((s) => s.lat !== 0 || s.lng !== 0), [filtered])
  // 좌표가 없어 지도에 못 선 공연도 아래 목록에는 나와야 합니다.
  // 안 그러면 올린 공연이 어디에도 없는 것처럼 보입니다.
  const noPin = useMemo(() => filtered.filter((s) => s.lat === 0 && s.lng === 0), [filtered])
  const listed = useMemo(() => [...visible, ...noPin], [visible, noPin])

  const handleView = useCallback((shows: MapShow[]) => setVisible(shows), [])

  return (
    <div className="lui-body">
        <div className="s2__top">
          <div className="s2__gap" />
          <button type="button" className="s2__search" onClick={() => navigate(P.search)}>
            공연 · 동아리 · 공연장 검색
          </button>
          <div className="s2__gap" />
          <div className="s2__filters">
            {mapFilters.map((f) => (
              <button
                key={f}
                type="button"
                className={`s2-chip${f === filter ? ' s2-chip--on' : ''}`}
                onClick={() => setFilter(f)}
              >
                {f}
              </button>
            ))}
          </div>
          <div className="s2__gap" />
        </div>

        <ShowMap
          shows={pinned}
          center={mapHome}
          me={myLocation}
          selectedId={selected}
          onSelect={(s) => setSelected(s.id)}
          onViewChange={handleView}
          height={430}
        />

        <div className="lui-mapsheet">
          <div className="lui-mapsheet__grip" />
          <SectionHeader
            title={`이 지역 공연 ${listed.length}개`}
            aside="목록으로"
            onAside={() => navigate(P.search)}
          />
          {listed.length === 0 ? (
            <p className="s2__empty">
              {filtered.length === 0
                ? `「${filter}」 조건에 맞는 공연이 없습니다. 다른 조건으로 보세요.`
                : filter === '전체'
                  ? '이 지역에는 아직 올라온 공연이 없습니다. 지도를 움직여 보세요.'
                  : `지금 보이는 지역에 「${filter}」 공연이 없습니다. 지도를 움직여 보세요.`}
            </p>
          ) : (
            <div className="s2__cards">
              {listed.map((show) => (
                <button
                  key={show.id}
                  type="button"
                  className="s2-card"
                  onClick={() => navigate(P.show(show.id))}
                >
                  <span className="s2-card__poster">
                    {show.poster && <img src={show.poster} alt="" />}
                    <span className="s2-card__like">
                      <Icon name="heart" size={16} />
                    </span>
                  </span>
                  <span className="s2-card__meta">
                    <span className="s2-card__title">{show.title}</span>
                    <span className="s2-card__sub">
                      {[show.venue, show.rough ? '대략적인 위치' : (show.distance ?? show.region)].filter(Boolean).join(' · ')}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
  )
}

export default MapPanel
