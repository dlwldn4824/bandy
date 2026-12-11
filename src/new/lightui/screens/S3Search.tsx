import { useState } from 'react'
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
import { clubPlace } from '../../mocks/auth.ts'
import './S3Search.css'

/** S3 검색 — Figma 206:2 */
const S3Search = () => {
  const navigate = useNavigate()
  const [query, setQuery] = useState(s.query)
  const [recent, setRecent] = useState(DEMO ? s.recent : [])

  /**
   * 동아리는 **서버에 등록된 것**을 보여 줍니다.
   *
   * 적어 둔 아홉 곳을 그대로 세우고 있었습니다. 눌러 들어가면 없는
   * 동아리였고, 팔로우도 아무 데도 남지 않았습니다.
   */
  const dir = useClubDirectory()
  const clubs = dir.map((c) => ({
    id: c.id,
    name: c.name,
    initial: c.name.slice(0, 1),
    sub: clubPlace(c),
  }))

  /** 많이 찾는 검색어 — 셀 길이 아직 없습니다. 지어낸 순위를 세우지 않습니다. */
  const trending = DEMO ? s.trending : []
  // 팔로우는 서버에 남습니다. 전에는 화면 안에만 있어서 나갔다 오면
  // 눌린 적이 없는 것처럼 보였습니다.
  const { isFollowing, toggle, busy, signedIn } = useFollows()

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
            />
            <button type="button" className="s3__cancel" onClick={() => navigate(P.map)}>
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

          <SectionHeader title="동아리" aside="더보기" onAside={() => navigate(P.clubs)} />
          <div className="lui-card s3__clubs">
            {clubs.length === 0 && (
              <p className="s3__none">아직 등록된 동아리가 없어요.</p>
            )}
            {clubs.map((club) => (
              <ListRow
                key={club.id}
                avatar={club.initial}
                title={club.name}
                sub={club.sub}
                slot={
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
