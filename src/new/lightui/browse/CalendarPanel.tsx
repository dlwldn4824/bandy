import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import SectionHeader from '../components/SectionHeader.tsx'
import Icon from '../components/Icon.tsx'
import { P } from '../paths.ts'
import { mapShows as demoShows, type MapShow } from '../../mocks/bandyLight.ts'
import { DEMO } from '../demo.ts'
import { usePublicShows, toBrowseShow } from '../shows/publicShows.ts'
import {
  WEEKDAY_LABELS,
  dayLabel,
  daysInMonth,
  firstWeekday,
  monthLabel,
  parseAt,
  sameMonth,
  shiftMonth,
  timeLabel,
  today,
  ymOf,
  type YearMonth,
} from '../calendar.ts'
import './CalendarPanel.css'

/**
 * 둘러보기의 「달력」 칸 — Figma 프레임 없음.
 *
 * 홈에는 「이번 주 열리는 행사」밖에 없어서 이번 달·다음 달을 훑을 곳이 없다는
 * 사용자 피드백으로 만든 화면입니다. 날짜 계산은 `calendar.ts` 에 모아 두었습니다.
 */
const CalendarPanel = () => {
  /*
    달력이 적어 둔 공연만 보고 있었습니다. 데모를 끄면 빈 배열이라,
    동아리가 공연을 올려도 달력에는 영영 아무 날도 안 찍혔습니다.
    달력은 좌표를 안 쓰니 서버 값만으로 그대로 섭니다.
  */
  // 지난 공연까지 받습니다 — 안 받으면 지난 달은 공연이 있었어도 늘 「공연 없음」 입니다
  const feed = usePublicShows(200, true)
  /*
    `useMemo` 로 묶어 둡니다. 안 묶으면 그릴 때마다 새 배열이 나와서
    아래 두 `useMemo` 의 의존 목록에 넣을 수가 없습니다.
  */
  const mapShows: MapShow[] = useMemo(
    () => (DEMO ? demoShows : feed.shows.map((s) => toBrowseShow(s))),
    [feed.shows],
  )
  const navigate = useNavigate()
  const now = today()

  // 처음 열면 오늘이 든 달. 그 달에 공연이 없으면 가장 가까운 다음 공연이 있는 달.
  const [month, setMonth] = useState<YearMonth>(() => {
    const here = { y: now.y, m: now.m }
    if (mapShows.some((s) => sameMonth(ymOf(s.at), here))) return here
    const next = [...mapShows].sort((a, b) => a.at.localeCompare(b.at)).find((s) => {
      const { y, m } = ymOf(s.at)
      return y * 12 + m >= here.y * 12 + here.m
    })
    return next ? ymOf(next.at) : here
  })
  const [picked, setPicked] = useState<number | null>(null)

  /*
    공연은 서버에서 나중에 옵니다.

    처음 열 때는 목록이 비어 있어서 「오늘이 든 달」 로 섭니다. 그 달에
    공연이 없으면 빈 달을 보여 주고 끝이었습니다 — 1월로 갔다가 12월로
    돌아와야 그제서야 보였습니다. 그래서 공연이 도착하면 한 번만,
    사람이 아직 달을 넘겨 보지 않았을 때만 가까운 달로 옮깁니다.
    넘겨 본 뒤에는 건드리지 않습니다 — 보던 달이 발밑에서 바뀌면
    누른 적도 없는데 화면이 움직인 셈이 됩니다.
  */
  const moved = useRef(false)
  useEffect(() => {
    if (moved.current || mapShows.length === 0) return
    moved.current = true
    const here = { y: now.y, m: now.m }
    if (mapShows.some((s) => sameMonth(ymOf(s.at), here))) return
    const next = [...mapShows]
      .sort((a, b) => a.at.localeCompare(b.at))
      .find((s) => {
        const { y, m } = ymOf(s.at)
        return y * 12 + m >= here.y * 12 + here.m
      })
    if (next) setMonth(ymOf(next.at))
  }, [mapShows, now.y, now.m])

  /** 이 달의 공연을 날짜별로 */
  const byDay = useMemo(() => {
    const map = new Map<number, MapShow[]>()
    for (const show of mapShows) {
      const { y, m, d } = parseAt(show.at)
      if (y !== month.y || m !== month.m) continue
      const list = map.get(d) ?? []
      list.push(show)
      map.set(d, list)
    }
    for (const list of map.values()) list.sort((a, b) => a.at.localeCompare(b.at))
    return map
  }, [month, mapShows])

  const monthShows = useMemo(
    () =>
      mapShows
        .filter((s) => sameMonth(ymOf(s.at), month))
        .sort((a, b) => a.at.localeCompare(b.at)),
    [month, mapShows],
  )

  const shown = picked === null ? monthShows : (byDay.get(picked) ?? [])
  const isThisMonth = month.y === now.y && month.m === now.m

  const go = (by: number) => {
    setMonth((m) => shiftMonth(m, by))
    setPicked(null)
  }

  // 1일 앞의 빈 칸 + 날짜 칸
  const blanks = firstWeekday(month)
  const total = daysInMonth(month)

  return (
    <div className="lui-body">
        <div className="cal">
          <div className="cal__gap-14" />

          <div className="cal__nav">
            <button type="button" className="cal__arrow" aria-label="이전 달" onClick={() => go(-1)}>
              <Icon name="chevron-left" size={16} />
            </button>
            <span className="cal__month">{monthLabel(month)}</span>
            <button type="button" className="cal__arrow" aria-label="다음 달" onClick={() => go(1)}>
              <Icon name="chevron-right" size={16} />
            </button>
            <span className="cal__count">
              {monthShows.length > 0 ? `공연 ${monthShows.length}개` : '공연 없음'}
            </span>
            {/* 상단 바가 없어진 자리 — 멀리 간 달에서 오늘로 돌아오는 길 */}
            {!isThisMonth && (
              <button
                type="button"
                className="cal__today"
                onClick={() => {
                  setMonth({ y: now.y, m: now.m })
                  setPicked(null)
                }}
              >
                오늘
              </button>
            )}
          </div>

          <div className="lui-card cal__grid">
            <div className="cal__week">
              {WEEKDAY_LABELS.map((w) => (
                <span key={w} className="cal__wd">
                  {w}
                </span>
              ))}
            </div>

            <div className="cal__days">
              {Array.from({ length: blanks }, (_, i) => (
                <span key={`b${i}`} className="cal__day cal__day--blank" />
              ))}
              {Array.from({ length: total }, (_, i) => {
                const d = i + 1
                const count = byDay.get(d)?.length ?? 0
                const isToday = isThisMonth && d === now.d
                const on = picked === d
                return (
                  <button
                    key={d}
                    type="button"
                    className={[
                      'cal__day',
                      count > 0 ? 'cal__day--has' : '',
                      isToday ? 'cal__day--today' : '',
                      on ? 'cal__day--on' : '',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                    aria-pressed={on}
                    aria-label={`${dayLabel(month.y, month.m, d)} 공연 ${count}개`}
                    disabled={count === 0}
                    onClick={() => setPicked(on ? null : d)}
                  >
                    <span className="cal__dnum">{d}</span>
                    {/* 공연이 있는 날에만 점. 여러 개면 두 개까지 (규칙 7 — 빨강은 데이터) */}
                    {count > 0 && (
                      <span className="cal__dots">
                        {Array.from({ length: Math.min(count, 2) }, (_, k) => (
                          <span key={k} className="cal__dot" />
                        ))}
                      </span>
                    )}
                  </button>
                )
              })}
            </div>
          </div>

          <div className="cal__gap-26" />
          <SectionHeader
            title={picked === null ? `${month.m}월 공연` : dayLabel(month.y, month.m, picked)}
            aside={picked === null ? undefined : '이 달 전체'}
            onAside={picked === null ? undefined : () => setPicked(null)}
          />

          <div className="cal__gap-12" />
          {shown.length === 0 ? (
            <p className="lui-note cal__empty">
              {monthShows.length === 0
                ? '이 달에는 아직 올라온 공연이 없습니다. 다른 달을 넘겨 보세요.'
                : '이 날에는 공연이 없습니다.'}
            </p>
          ) : (
            <div className="cal__list">
              {shown.map((show) => {
                const { m, d } = parseAt(show.at)
                return (
                  <button
                    key={show.id}
                    type="button"
                    className="lui-card cal-row"
                    onClick={() => navigate(P.show(show.id))}
                  >
                    <span className="cal-row__when">
                      <span className="cal-row__date">
                        {m}.{d}
                      </span>
                      <span className="cal-row__time">{timeLabel(show.at)}</span>
                    </span>
                    <span className="cal-row__poster">
                      {show.poster && <img src={show.poster} alt="" />}
                    </span>
                    <span className="cal-row__main">
                      <span className="cal-row__title">{show.title}</span>
                      <span className="cal-row__sub">
                        {show.venue} · {show.region}
                      </span>
                    </span>
                    {show.free && <span className="lui-pill lui-pill--soft">무료</span>}
                    <Icon name="chevron-right" size={18} className="cal-row__chev" />
                  </button>
                )
              })}
            </div>
          )}

          <div className="cal__gap-26" />
        </div>
      </div>
  )
}

export default CalendarPanel
