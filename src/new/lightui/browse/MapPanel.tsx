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

/**
 * 적어 둔 공연을 조건 없이 핀으로 꽂고 있었습니다. 운영에서 열면
 * 노원 한복판에 있지도 않은 공연이 떠 있었고, 눌러서 예매까지
 * 갔습니다. 둘러보기 목록은 이미 비는데 지도만 남아 있었습니다.
 */
const mapShows: MapShow[] = DEMO ? demoShows : []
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
  const [visible, setVisible] = useState<MapShow[]>(mapShows)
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
  }, [filter])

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
          shows={filtered}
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
            title={`이 지역 공연 ${visible.length}개`}
            aside="목록으로"
            onAside={() => navigate(P.search)}
          />
          {visible.length === 0 ? (
            <p className="s2__empty">
              {filtered.length === 0
                ? `「${filter}」 조건에 맞는 공연이 없어요. 다른 조건으로 보세요.`
                : filter === '전체'
                  ? '이 지역에는 아직 올라온 공연이 없어요. 지도를 움직여 보세요.'
                  : `지금 보이는 지역에 「${filter}」 공연이 없어요. 지도를 움직여 보세요.`}
            </p>
          ) : (
            <div className="s2__cards">
              {visible.map((show) => (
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
                      {show.venue} · {show.distance ?? show.region}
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
