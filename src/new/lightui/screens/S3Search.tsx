import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Phone from '../components/Phone.tsx'
import TabBar from '../components/TabBar.tsx'
import SectionHeader from '../components/SectionHeader.tsx'
import ListRow from '../components/ListRow.tsx'
import { P } from '../paths.ts'
import { search as s } from '../../mocks/bandyLight.ts'
import { DEMO } from '../demo.ts'
import { useClubDirectory } from '../clubs/directory.ts'
import { useFollows } from '../clubs/follows.ts'
import { clubPlace, findClubs } from '../../mocks/auth.ts'
import { useGoBack } from '../useGoBack.ts'
import Face from '../components/Face.tsx'
import { useMembership } from '../auth/membership.ts'
import { shortDate, upcoming, usePublicShows } from '../shows/publicShows.ts'
import './S3Search.css'

/** S3 검색 — Figma 206:2 */
const S3Search = () => {
  const navigate = useNavigate()
  /**
   * 「취소」 는 **왔던 자리**로 돌아갑니다.
   *
   * 지도로 보내고 있었습니다. 동아리 탭의 돋보기나 동아리 페이지의
   * 「동아리 더 찾아보기」 로 들어온 사람은, 취소를 눌렀는데 지도에
   * 서 있었습니다 — 취소는 방금 한 일을 되돌리는 단추입니다.
   */
  const goBack = useGoBack()
  // 검색 칸이 「밴드」 가 적힌 채로 열렸습니다 — 견본 값이었습니다
  const [query, setQuery] = useState(DEMO ? s.query : '')
  const [recent, setRecent] = useState(DEMO ? s.recent : [])

  /**
   * 동아리는 **서버에 등록된 것**을 보여 줍니다.
   *
   * 적어 둔 아홉 곳을 그대로 세우고 있었습니다. 눌러 들어가면 없는
   * 동아리였고, 팔로우도 아무 데도 남지 않았습니다.
   */
  const dir = useClubDirectory()
  /**
   * 적은 글자로 **거릅니다**.
   *
   * 검색 칸이 그냥 글자만 받고 있었습니다. 「하모닉」 을 적어도 목록은
   * 아홉 곳 그대로였습니다 — 검색 화면에서 검색이 안 되는 셈입니다.
   * 가입 화면의 「우리 동아리 찾기」 와 같은 기준(`findClubs`)을 씁니다:
   * 이름으로도 참여 코드로도 찾습니다.
   */
  const clubs = useMemo(
    () =>
      findClubs('', query, dir).map((c) => ({
        id: c.id,
        name: c.name,
        initial: c.name.slice(0, 1),
        // 동아리가 올린 로고 — 없으면 첫 글자로 그립니다
        logo: c.logo,
        sub: clubPlace(c),
      })),
    [dir, query],
  )

  /*
    공연도 찾습니다. 홈에서 공연을 찾을 길이 「이번 주」 줄과 달력뿐이었습니다.
    제목 · 동아리 이름 · 공연장으로 찾고, 안 끝난 공연만 가까운 날 순으로 둡니다.
  */
  const showsLoad = usePublicShows()
  const shows = useMemo(() => {
    const q = query.trim().toLowerCase().replace(/\s+/g, '')
    if (!q) return []
    return upcoming(showsLoad.shows)
      .filter((x) =>
        [x.title, x.clubName, x.venueName].some((f) => f.toLowerCase().replace(/\s+/g, '').includes(q)),
      )
      .slice(0, 8)
  }, [showsLoad.shows, query])

  /** 많이 찾는 검색어 — 셀 길이 아직 없습니다. 지어낸 순위를 세우지 않습니다. */
  const trending = DEMO ? s.trending : []
  // 팔로우는 서버에 남습니다. 전에는 화면 안에만 있어서 나갔다 오면
  // 눌린 적이 없는 것처럼 보였습니다.
  const { isFollowing, toggle, busy, signedIn } = useFollows()
  // 내가 든 동아리는 팔로우 단추 대신 운영진 · 부원 딱지를 답니다
  const { memberships } = useMembership()
  const roleOf = (id: string) => memberships.find((m) => m.clubId === id)?.role

  return (
    <Phone>
      <div className="lui-body">
        <div className="s3">
          <div className="s3__gap-14" />
          <div className="s3__bar">
            <input
              className="lui-input"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="검색어"
              placeholder="공연 · 동아리 · 공연장 이름"
              enterKeyHint="search"
              autoFocus
            />
            <button type="button" className="s3__cancel" onClick={() => goBack()}>
              취소
            </button>
          </div>

          <div className="s3__gap-26" />
          {recent.length > 0 && (
            <>
              <SectionHeader title="최근 검색" aside="모두 지우기" onAside={() => setRecent([])} />
              <div className="s3__recent">
                {recent.map((word) => (
                  <button
                    key={word}
                    type="button"
                    className="lui-pill lui-pill--lg lui-pill--outline"
                    onClick={() => setQuery(word)}
                  >
                    {word}
                  </button>
                ))}
              </div>
              <div className="s3__gap-26" />
            </>
          )}

          {/*
            「더보기」 가 동아리 탭으로 갔습니다. 그 탭은 **내가 팔로우한
            동아리**를 보여 주는 자리라, 더 찾아보려고 누른 사람은 자기가
            이미 아는 목록을 받았습니다. 이 목록이 등록된 동아리 전부라
            더 볼 것이 없습니다 — 몇 곳인지만 적습니다.
          */}
          {query.trim() && (
            <>
              <SectionHeader title="공연" aside={shows.length > 0 ? String(shows.length) : undefined} />
              <div className="lui-card s3__clubs">
                {shows.length === 0 && (
                  <p className="s3__none">
                    {showsLoad.state === 'loading'
                      ? '공연을 찾는 중입니다…'
                      : showsLoad.state === 'failed'
                        ? '공연 목록을 불러오지 못했습니다. 잠시 뒤 다시 찾아 주세요.'
                        : `‘${query.trim()}’ 으로 찾은 다가오는 공연이 없습니다.`}
                  </p>
                )}
                {shows.map((x) => (
                  <ListRow
                    key={x.id}
                    avatar={<Face initial={(x.clubName || x.title).slice(0, 1)} src={x.poster} />}
                    title={x.title || x.clubName}
                    sub={[x.clubName, x.venueName, shortDate(x.startsAt)].filter(Boolean).join(' · ')}
                    chevron
                    onClick={() => navigate(P.show(x.id))}
                  />
                ))}
              </div>
              <div className="s3__gap-26" />
            </>
          )}

          <SectionHeader title="동아리" aside={clubs.length > 0 ? String(clubs.length) : undefined} />
          <div className="lui-card s3__clubs">
            {clubs.length === 0 && (
              <p className="s3__none">
                {query.trim()
                  ? `‘${query.trim()}’ 으로 찾은 동아리가 없습니다.`
                  : '아직 등록된 동아리가 없습니다.'}
              </p>
            )}
            {clubs.map((club) => (
              <ListRow
                key={club.id}
                avatar={<Face initial={club.initial} src={club.logo} />}
                title={club.name}
                sub={club.sub}
                slot={
                  roleOf(club.id) ? (
                    <span className="lui-pill lui-pill--lg lui-pill--ink">
                      {roleOf(club.id) === 'manager' ? '운영진' : '부원'}
                    </span>
                  ) : (
                  <button
                    type="button"
                    className={`lui-pill lui-pill--lg${
                      isFollowing(club.id) ? ' lui-pill--ink' : ' lui-pill--outline'
                    }`}
                    aria-pressed={isFollowing(club.id)}
                    disabled={busy === club.id}
                    onClick={(e) => {
                      // 행 전체가 동아리로 가는 버튼이라, 팔로우는 그 위에서 멈춰 세웁니다
                      e.stopPropagation()
                      if (!signedIn) {
                        navigate(P.start())
                        return
                      }
                      void toggle(club.id, club.name)
                    }}
                  >
                    {isFollowing(club.id) ? '팔로잉' : '팔로우'}
                  </button>
                  )
                }
                slotInteractive
                onClick={() => navigate(P.club(club.id))}
              />
            ))}
          </div>

          {/* 순위가 없으면 칸 자체를 세우지 않습니다 — 빈 카드만 남습니다 */}
          {trending.length > 0 && (
            <>
              <div className="s3__gap-26" />
              <SectionHeader title="많이 찾는 검색어" />
            <div className="lui-card s3__trend">
              {trending.map((row) => (
                <button
                  key={row.rank}
                  type="button"
                  className="s3__trend-row"
                  onClick={() => setQuery(row.word)}
                >
                  <span className="s3__rank">{row.rank}</span>
                  <span className="s3__word">{row.word}</span>
                  <span className="s3__delta">{row.delta}</span>
                </button>
              ))}
            </div>
            </>
          )}
        </div>
      </div>
      <TabBar active="home" />
    </Phone>
  )
}

export default S3Search
