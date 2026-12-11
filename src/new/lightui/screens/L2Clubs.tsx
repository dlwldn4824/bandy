import { Fragment, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Phone from '../components/Phone.tsx'
import TabBar from '../components/TabBar.tsx'
import SectionHeader from '../components/SectionHeader.tsx'
import DarkCard from '../components/DarkCard.tsx'
import Button from '../components/Button.tsx'
import Icon from '../components/Icon.tsx'
import { P } from '../paths.ts'
import { useMembership } from '../auth/membership.ts'
import { agoText, useClubNews, WORD_MAX } from '../clubs/news.ts'
import { clubFeed, showRun } from '../../mocks/bandyLight.ts'
import { DEMO } from '../demo.ts'
import { useFollows } from '../clubs/follows.ts'
import { clubFacts, myFacts } from '../../mocks/auth.ts'
import { recommendClubs } from '../recommend.ts'
import './L2Clubs.css'

/**
 * L2 동아리 — 관객이 따라다니는 밴드.
 *
 * 전에는 이 탭이 모집 글과 받은 제안으로 채워져 있었습니다. 그건 운영진이
 * 하는 일이라 마이 > 운영 아래(S25)로 옮겼습니다. 탭이 다섯 칸뿐이라,
 * 관객이면서 부원인 사람이 「어느 탭에서 찾지」 하고 헤맸습니다.
 *
 * 그래서 이 탭은 관객 기준으로 다시 짰습니다 — 찜한 동아리, 그 동아리의
 * 다음 공연, 활동 소식, 추천. 부원·운영진에게는 맨 위에 우리 동아리로
 * 들어가는 줄 하나만 더 둡니다.
 */
const L2Clubs = () => {
  const navigate = useNavigate()
  const { membership, memberships, inClub, isManager, switchMembership } = useMembership()
  // 동아리만. 공연장 소속은 이 탭이 다루는 것이 아닙니다
  const myClubs = memberships.filter((m) => m.kind === 'club')
  /**
   * 한마디 — 소식은 읽기만 할 수 있었습니다.
   * 글쓰기 화면을 따로 만들면 아무도 안 쓰니 목록 바로 위에 한 줄 칸을 둡니다.
   */
  const { mine: myWords, post, remove } = useClubNews()
  const [word, setWord] = useState('')

  /**
   * 팔로우한 동아리 — 서버에 남은 것입니다.
   *
   * 적어 둔 여섯 곳을 세우고 있었습니다. 눌러 들어가면 없는 동아리였고,
   * 「다음 공연」 포스터도 적어 둔 것이었습니다. 공연을 서버에서 읽어 오는
   * 길은 아직 없어서, 지금은 이름과 「공연 준비 중」 까지만 참입니다.
   */
  const { following: followed } = useFollows()
  const following = DEMO
    ? clubFeed.following
    : followed.map((c) => ({
        id: c.clubId,
        name: c.clubName,
        initial: c.clubName.slice(0, 1),
        sub: '',
        next: null as (typeof clubFeed.following)[number]['next'] | null,
      }))

  // 「같은 장르 · 3km」 를 목에 적어 두는 대신 사실에서 계산합니다.
  // 근거가 모자라면 이유를 지어내지 않고 「아직 아는 게 적어서」 라고 말합니다.
  // 추천은 적어 둔 동아리 아홉 곳을 밑감으로 씁니다 — 데모에서만 섭니다.
  const suggestions = useMemo(() => (DEMO ? recommendClubs(clubFacts, myFacts) : []), [])

  return (
    <Phone>
      <div className="lui-body">
        <div className="l2">
          <div className="l2__gap-14" />
          <div className="l2__head">
            <h1 className="l2__title">동아리</h1>
            <button
              type="button"
              className="l2__more"
              onClick={() => navigate(P.search)}
              aria-label="동아리 찾기"
            >
              <Icon name="search" size={18} />
            </button>
          </div>

          {/* 동아리에 든 사람에게만 — 관객에게는 운영 자리를 아예 안 그립니다.
              「운영진만 할 수 있어요」 를 띄우는 것보다 낫습니다. 가입 입구에서
              이미 고르고 들어온 사람들이라서요. */}
          {inClub && myClubs.length > 0 && (
            <>
              <div className="l2__gap-14" />
              {/*
                동아리 **전부** 를 한 상자에 쌓습니다.

                전에는 보고 있는 하나만 그렸습니다. 두 동아리의 운영진인
                사람에게는 나머지가 아예 없는 것처럼 보였고, 바꾸는 길은
                공연 관리 안에만 있어서 찾을 수가 없었습니다.

                동아리마다 상자를 따로 세워 봤더니 「내 것」 이 둘로 쪼개져
                보였습니다. 한 상자에 줄로 쌓습니다 — 여러 곳에 들어 있어도
                내 자리는 하나입니다.

                고르면 보고 있는 동아리가 그쪽으로 바뀝니다. 맨 아래 운영
                줄은 보고 있는 동아리의 것이라, 안 바꾸면 방금 누른 곳이
                아니라 엉뚱한 쪽으로 갑니다.
              */}
              <DarkCard>
                {myClubs.map((m, i) => (
                  <Fragment key={m.clubId}>
                    {i > 0 && <span className="lui-darkcard__line" />}
                    <button
                      type="button"
                      className="lui-darkcard__hit"
                      onClick={() => {
                        switchMembership(m.clubId)
                        navigate(P.club(m.clubId))
                      }}
                    >
                      <span className="lui-darkcard__head">
                        <span className="lui-darkcard__avatar">{m.clubName.slice(0, 1)}</span>
                        <span className="lui-darkcard__main">
                          <span className="lui-darkcard__name">{m.clubName}</span>
                          <span className="lui-darkcard__sub">
                            {m.role === 'manager' ? '운영진' : '부원'}
                            {myClubs.length > 1 && m.clubId === membership?.clubId
                              ? ' · 보고 있는 동아리'
                              : ''}
                          </span>
                        </span>
                        <Icon name="chevron-right" size={18} className="lui-darkcard__chev" />
                      </span>
                    </button>
                  </Fragment>
                ))}

                {/* 「다음 공연」 은 적어 둔 공연 하나를 가리키고 있었습니다.
                    공연을 서버에서 읽어 오는 길이 아직 없어서, 데모 밖에서는
                    가리킬 공연이 없습니다 — 줄 자체를 세우지 않습니다. */}
                {DEMO && (
                  <>
                    <span className="lui-darkcard__line" />
                    <button
                      type="button"
                      className="lui-darkcard__foot lui-darkcard__hit"
                      // 「다음 공연」 은 부원도 보는 줄입니다. P.run 은 운영진
                      // 전용이라 부원이 누르면 게이트를 만납니다 — B1 을 고치기
                      // 전에는 부원이 아예 없어서 드러나지 않던 자리입니다.
                      onClick={() =>
                        navigate(isManager ? P.run(showRun.showId) : P.show(showRun.showId))
                      }
                    >
                      <span className="lui-darkcard__foot-text">
                        <span className="lui-darkcard__strong">다음 공연</span> · {showRun.when}
                      </span>
                      <Icon name="chevron-right" size={18} className="lui-darkcard__chev" />
                    </button>
                  </>
                )}

                {/* 보고 있는 동아리의 것 하나만. 동아리마다 달면 같은 줄이
                    둘씩 쌓여 어느 쪽인지 알 수 없습니다 */}
                {isManager && (
                  <>
                    <span className="lui-darkcard__line" />
                    <button
                      type="button"
                      className="lui-darkcard__foot lui-darkcard__hit"
                      onClick={() => navigate(P.clubOps)}
                    >
                      <span className="lui-darkcard__foot-text">
                        <span className="lui-darkcard__strong">함께 공연할 팀 구하기</span> · 모집 · 제안
                      </span>
                      <Icon name="chevron-right" size={18} className="lui-darkcard__chev" />
                    </button>
                  </>
                )}
              </DarkCard>
            </>
          )}

          <div className="l2__gap-26" />
          {/* 우리 동아리와 찜한 동아리에서 무슨 일이 있었나 — 이 탭에서 제일 자주 볼 것 */}
          <SectionHeader title="소식" aside={inClub ? '우리 · 찜한 동아리' : '찜한 동아리'} />
          <div className="l2__gap-12" />
          {/* 동아리 사람만 올립니다. 관객에게는 칸 자체가 없습니다 */}
          {inClub && (
            <div className="l2-say">
              <span className="l2-say__avatar">{membership?.clubName.slice(0, 1)}</span>
              <input
                className="l2-say__input"
                value={word}
                onChange={(e) => setWord(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && word.trim()) {
                    post(word)
                    setWord('')
                  }
                }}
                placeholder="한마디 — 오늘 합주 끝, 셋리스트 올림…"
                maxLength={WORD_MAX}
              />
              {word.trim() !== '' && (
                <button
                  type="button"
                  className="l2-say__go"
                  onClick={() => {
                    post(word)
                    setWord('')
                  }}
                >
                  올리기
                </button>
              )}
            </div>
          )}

          {/* 카드도 아바타도 없이 — 읽는 것이라 글이 앞에 섭니다 */}
          <div className="l2__news">
            {/* 방금 올린 한마디가 맨 위에 — 올렸는데 안 보이면 안 올라간 줄 압니다 */}
            {myWords.map((w) => (
              <div key={w.id} className="l2-news l2-news--mine">
                <span className="l2-news__rail" aria-hidden />
                <span className="l2-news__body">
                  <span className="l2-news__text">{w.text}</span>
                  <span className="l2-news__who">
                    <span className="l2-news__from l2-news__from--mine">우리 동아리</span>
                    {w.club} · {agoText(w.at)}
                    {/* 잘못 올린 한 줄을 지울 길 — 올리기만 되고 못 지우면 못 올립니다 */}
                    <button type="button" className="l2-news__del" onClick={() => remove(w.id)}>
                      지우기
                    </button>
                  </span>
                </span>
              </div>
            ))}
            {/* 동아리에 없는 사람에게 「우리 동아리」 소식은 남의 것입니다 */}
            {/* 적어 둔 소식입니다. 「멜로딕이 공연을 올렸어요」 를 실제로 쓰는
                사람에게 보여 주면 없는 공연을 보러 갑니다. */}
            {(DEMO ? clubFeed.news : [])
              .filter((n) => inClub || n.source !== 'mine')
              .map((n) => (
              <button
                key={n.id}
                type="button"
                className="l2-news"
                onClick={() =>
                  navigate(n.to === 'show' ? P.show(showRun.showId) : P.club('melodic'))
                }
              >
                <span className="l2-news__rail" aria-hidden />
                <span className="l2-news__body">
                  <span className="l2-news__text">{n.text}</span>
                  <span className="l2-news__who">
                    <span
                      className={`l2-news__from${n.source === 'mine' ? ' l2-news__from--mine' : ''}`}
                    >
                      {n.source === 'mine' ? '우리 동아리' : '찜한 동아리'}
                    </span>
                    {n.club} · {n.at}
                  </span>
                </span>
              </button>
            ))}
          </div>

          <div className="l2__gap-26" />
          <SectionHeader
            title={clubFeed.suggestTitle}
            aside="더보기"
            onAside={() => navigate(P.search)}
          />
          <p className="l2__note">{clubFeed.suggestNote}</p>
          <div className="l2__gap-12" />
          <div className="l2__sug">
            {suggestions.map(({ club, reasons, sub }) => (
              <button
                key={club.id}
                type="button"
                className="l2-sug"
                onClick={() => navigate(P.club(club.id))}
              >
                <span className="l2-sug__head">
                  <span className="l2-sug__avatar">{club.initial}</span>
                  <span className="l2-sug__who">
                    <span className="l2-sug__name">{club.name}</span>
                    <span className="l2-sug__sub">{sub}</span>
                  </span>
                </span>
                {/* 근거는 한 줄로 이어 붙이지 않고 하나씩 세웁니다 — 그래야 읽힙니다 */}
                <span className="l2-sug__why">
                  {reasons.map((r) => (
                    <span key={r} className="l2-sug__reason">
                      {r}
                    </span>
                  ))}
                </span>
              </button>
            ))}
          </div>
          <div className="l2__gap-26" />
          <SectionHeader
            title="찜한 동아리"
            aside={following.length > 0 ? String(following.length) : undefined}
          />

          {following.length === 0 ? (
            <div className="lui-card l2-empty">
              <p className="l2-empty__title">{clubFeed.emptyTitle}</p>
              <p className="l2-empty__body">{clubFeed.emptyBody}</p>
              <Button variant="ghost" onClick={() => navigate(P.search)}>
                {clubFeed.emptyCta}
              </Button>
            </div>
          ) : (
            /* 홈의 공연 줄과 같은 가로 흐름 — 다음 공연 포스터가 주인공입니다 */
            <div className="l2__fav">
              {following.map((club) => (
                <button
                  key={club.id}
                  type="button"
                  className="l2-fav"
                  onClick={() => navigate(P.club(club.id))}
                >
                  <span className={`l2-fav__poster${club.next ? '' : ' l2-fav__poster--none'}`}>
                    {club.next?.poster ? (
                      <img src={club.next.poster} alt="" />
                    ) : (
                      <span className="l2-fav__soon">{clubFeed.noNext}</span>
                    )}
                    <span className="l2-fav__badge">{club.initial}</span>
                  </span>
                  <span className="l2-fav__name">{club.name}</span>
                  <span className="l2-fav__when">
                    {club.next ? `${club.next.when.split(' ')[0]} · ${club.next.venue}` : club.sub}
                  </span>
                </button>
              ))}
            </div>
          )}


          <div className="l2__gap-26" />
        </div>
      </div>
      <TabBar active="club" />
    </Phone>
  )
}

export default L2Clubs
