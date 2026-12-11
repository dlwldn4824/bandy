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
import { useGoBack } from '../useGoBack.ts'
import { useRole } from '../auth/role.ts'
import { copyLink, shareBySms } from '../share/share.ts'
import ReportMenu from '../safety/ReportMenu.tsx'
import { clubFor, clubNotFound } from '../../mocks/bandyLight.ts'
import { DEMO } from '../demo.ts'
import { useClubDetail } from '../clubs/detail.ts'
import { useFollows } from '../clubs/follows.ts'
import './S4Club.css'

/** S4 동아리 상세 — Figma 207:2 */
const S4Club = () => {
  const navigate = useNavigate()
  const [reporting, setReporting] = useState(false)
  const goBack = useGoBack()
  const { isManager } = useRole()
  const { clubId = 'melodic' } = useParams()
  const link = `${window.location.origin}${P.club(clubId)}`

  const { isFollowing, toggle, busy, signedIn } = useFollows()
  const following = isFollowing(clubId)

  /**
   * 서버에 등록된 동아리를 먼저 봅니다.
   *
   * 적어 둔 아홉 곳만 알고 있었습니다. 그래서 실제로 등록한 동아리를
   * 누르면 「아직 밴디에 등록하지 않은 동아리예요」 가 떴습니다 — 등록한
   * 사람이 자기 동아리를 보고 그 말을 들었습니다.
   */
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

  // 밴디에 아직 등록하지 않은 동아리 — 없는 정보를 지어내지 않고 그렇다고 말합니다
  if (!c) {
    const guessedName = /^[a-z0-9-]+$/i.test(clubId) ? null : decodeURIComponent(clubId)
    return (
      <Phone>
        <TopBar title={guessedName ?? '동아리'} />
        <div className="lui-body">
          <div className="s4-none">
            <span className="s4-none__mark">
              <Icon name="search" size={22} />
            </span>
            <p className="s4-none__title">{clubNotFound.title}</p>
            <p className="s4-none__body">{clubNotFound.body}</p>
          </div>
        </div>
        <div className="lui-bottombar">
          <Button block onClick={() => navigate(P.search)}>
            {clubNotFound.cta}
          </Button>
        </div>
        <TabBar active="club" />
    </Phone>
    )
  }

  return (
    <Phone>
      <div className="lui-body">
        <div className={`s4__hero${c.cover ? '' : ' s4__hero--plain'}`}>
          {/* 표지를 올리는 길이 아직 없습니다. src 를 빈 값으로 두면 브라우저가
              페이지를 한 번 더 받아 갑니다 — 아예 안 그립니다. 적어 둔 포스터
              벽을 깔면 남의 공연 포스터가 이 동아리 것처럼 보입니다. */}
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
                ...(isManager
                  ? [{ label: '공연 관리', sub: '입금 · 입장 · 정산', to: P.console }]
                  : []),
                { label: '대화 열기', to: P.chat('melodic') },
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
          <div className="s4__avatar">{c.initial}</div>
          <div className="s4__gap-14" />
          <h1 className="s4__name">{c.name}</h1>
          <p className="s4__sub">{c.sub}</p>
          {/* 인스타가 있는 동아리만 — 없으면 아예 그리지 않습니다 */}
          {c.instagram && (
            <a
              className="s4__insta"
              href={`https://www.instagram.com/${c.instagram}/`}
              target="_blank"
              rel="noopener noreferrer"
            >
              <Icon name="instagram" size={15} />@{c.instagram}
            </a>
          )}

          <div className="s4__gap-26" />
          <div className="lui-card s4__stats">
            {c.stats.map((stat) =>
              /* 교류 동아리 수는 연결 지도(C1)로 들어가는 길입니다 */
              stat.k === '교류 동아리' ? (
                <button
                  key={stat.k}
                  type="button"
                  className="s4__stat s4__stat--link"
                  onClick={() => navigate(P.connections)}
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
            {/* 규칙 1 — 이 화면의 기본 버튼은 팔로우 하나 */}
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
                void toggle(clubId, c.name)
              }}
            >
              {following ? '팔로잉' : '팔로우'}
            </Button>
            {/* 교류 제안은 운영진 일입니다 */}
            {isManager && (
              <Button variant="ghost" onClick={() => navigate(P.chat(clubId))}>
                교류 제안
              </Button>
            )}
          </div>

          {/* 소개를 아직 안 적은 동아리에 머리글만 떠 있었습니다 */}
          {c.about ? (
            <>
              <div className="s4__gap-26" />
              <SectionHeader title="소개" />
              <p className="s4__about">{c.about}</p>
            </>
          ) : null}

          <div className="s4__gap-26" />
          <SectionHeader title="다가오는 공연" aside={c.upcoming ? '1' : '0'} />
          <div className="lui-card s4__upcoming">
            {c.upcoming ? (
              <ListRow
                avatar={<img src={c.upcoming.thumb} alt="" />}
                title={c.upcoming.title}
                sub={c.upcoming.sub}
                chevron
                onClick={() => navigate(P.show('glow'))}
              />
            ) : (
              <p className="s4__empty">잡힌 공연이 아직 없어요.</p>
            )}
          </div>

          <div className="s4__gap-26" />
          <SectionHeader title="지난 공연" aside={String(c.pastCount)} />
          <div className="lui-card s4__past">
            {c.past.length === 0 && <p className="s4__empty">아직 올라온 공연 기록이 없어요.</p>}
            {c.past.map((show) => (
              <ListRow
                key={show.title}
                title={show.title}
                sub={show.sub}
                chevron
                onClick={() => navigate(P.show('glow'))}
              />
            ))}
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
    </Phone>
  )
}

export default S4Club
