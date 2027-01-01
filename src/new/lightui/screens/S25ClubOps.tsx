import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import Phone from '../components/Phone.tsx'
import TabBar from '../components/TabBar.tsx'
import TopBar from '../components/TopBar.tsx'
import SectionHeader from '../components/SectionHeader.tsx'
import Dots from '../components/Dots.tsx'
import Button from '../components/Button.tsx'
import Icon from '../components/Icon.tsx'
import Sheet from '../components/Sheet.tsx'
import ConnectedResult from '../components/ConnectedResult.tsx'
import { P } from '../paths.ts'
import { useRemembered } from '../local/remember.ts'
import { useRole } from '../auth/role.ts'
import { DEMO } from '../demo.ts'
import { subjectParticle, withParticle } from '../korean.ts'
import { useRecruitPosts, useMyRecruitPosts, setRecruitOpen, deleteRecruit, type RecruitPost } from '../clubs/recruits.ts'
import { getMembership } from '../auth/membership.ts'
import { useClubDirectoryLoad } from '../clubs/directory.ts'
import { useExchange, standingWith } from '../clubs/exchange.ts'
import type { ReceivedProposal } from '../../mocks/bandyLight.ts'
import {
  myClub,
  receivedProposals,
  sentProposals,
  suggestedClubs,
} from '../../mocks/bandyLight.ts'
import Face from '../components/Face.tsx'
import './L2Clubs.css'

const man = (n: number) => `${(n / 10000).toLocaleString('ko-KR')}만 원`

/**
 * S25 함께 공연할 팀 — 모집 글과 제안.
 *
 * 전에는 동아리 탭(L2)에 있었습니다. 그런데 이건 **운영진이 하는 일**입니다.
 * 탭이 다섯 칸뿐이라, 관객이면서 부원인 사람이 「어느 탭에서 찾지」 하고
 * 헤맸습니다. 그래서 관객이 쓰는 것은 동아리 탭에 남기고, 운영하는 일은
 * 마이 > 운영(S18) 아래로 모았습니다.
 *
 * 화면 자체는 옮겨 온 것이라 안의 세 탭은 그대로입니다.
 */

/** 「멜로딕이 렉사와」 처럼 조사를 붙여 한 줄로 */
function connectedLine(mine: string, theirs: string) {
  const a = mine.split(' · ')[0]
  const b = theirs.split(' · ')[0]
  return `${a}${withParticle(a)} ${b}${subjectParticle(b)}`
}

type TabKey = 'recruit' | 'received' | 'sent'

const S25ClubOps = () => {
  const [params, setParams] = useSearchParams()
  const { isManager } = useRole()

  const asked = params.get('tab') as TabKey | null
  /*
    「받은 제안 · 보낸 제안」 은 데모에서만 채워졌습니다. 서버에 그런 것이
    없어서, 실제로 쓰는 사람에게는 늘 빈 탭 두 개였습니다. 다른 동아리와
    실제로 주고받는 것은 교류 신청이라, 밖에서는 탭을 빼고 교류 화면으로
    가는 줄을 둡니다.
  */
  const allowed: TabKey[] = !DEMO ? ['recruit'] : isManager ? ['recruit', 'received', 'sent'] : ['recruit', 'received']
  const tab: TabKey = asked && allowed.includes(asked) ? asked : 'recruit'

  const goTab = (next: TabKey) => {
    const q = new URLSearchParams(params)
    if (next === 'recruit') q.delete('tab')
    else q.set('tab', next)
    setParams(q)
  }

  const tabs: { key: TabKey; label: string }[] = (
    [
    { key: 'recruit' as TabKey, label: '팀 구합니다' },
    { key: 'received' as TabKey, label: DEMO ? `받은 제안 ${myClub.received}` : '받은 제안' },
    ...(isManager ? [{ key: 'sent' as TabKey, label: '보낸 제안' }] : []),
    ] as { key: TabKey; label: string }[]
  ).filter((t) => allowed.includes(t.key))

  return (
    <Phone>
      <TopBar title="함께 공연할 팀" fallback={P.console} />
      <div className="lui-body">
        <div className="l2">
          <div className="l2__gap-14" />
          {allowed.length > 1 && (
          <div className="lui-utabs" role="tablist">
            {tabs.map((t) => (
              <button
                key={t.key}
                type="button"
                role="tab"
                aria-selected={t.key === tab}
                className={`lui-utab${t.key === tab ? ' lui-utab--on' : ''}`}
                onClick={() => goTab(t.key)}
              >
                {t.label}
              </button>
            ))}
          </div>
          )}

          {tab === 'recruit' && <RecruitTab />}
          {tab === 'received' && <ReceivedTab />}
          {tab === 'sent' && isManager && <SentTab />}
        </div>
      </div>
      <TabBar active="ops" />
    </Phone>
  )
}

export default S25ClubOps

/* ── 팀 구해요 ──────────────────────────────────────── */

/**
 * 모집 글 한 장.
 *
 * 전에는 적어 둔 값을 그렸습니다. 운영에서 렉사·손아름 같은 없는
 * 동아리가 「2팀 구해요」 하고 서 있었고, 제안을 보내면 아무 데도 가지
 * 않았습니다. 그래서 치워 두고 「아직 길이 없습니다」 라고 적어 뒀는데 —
 * 올리는 쪽(S5)도 아무 데도 안 올리고 있었으니 양쪽이 다 비어 있던
 * 셈입니다. 이제 둘이 같은 것을 봅니다.
 */
const RecruitCard = ({
  post,
  mine,
  onChanged,
}: {
  post: RecruitPost
  /** 우리 글이면 고치기·닫기, 남의 글이면 제안하기 */
  mine: boolean
  onChanged: () => void
}) => {
  const navigate = useNavigate()
  const { isManager } = useRole()
  const [busy, setBusy] = useState(false)
  const [asking, setAsking] = useState<'close' | 'delete' | null>(null)

  // 「밴디 빈 날에서 연결」 로 올라온 옛 글도 아직 자리가 없는 글입니다
  const where = (post.venueKind === 'own' && post.venueName) || '공연장 미정'

  return (
    <div className="lui-card l2-post">
      <div className="l2-post__head">
        <span className="l2-post__avatar">{(post.clubName || '밴').slice(0, 1)}</span>
        <span className="l2-post__who">
          <span className="l2-post__club">{post.clubName || '이름 없는 동아리'}</span>
          <span className="l2-post__clubsub">{post.university || '학교 없음'}</span>
        </span>
        <span className={`lui-pill${post.status === 'open' ? '' : ' lui-pill--soft'}`}>
          {post.status === 'open' ? `${post.short}팀 더` : '마감'}
        </span>
      </div>

      <p className="l2-post__title">{post.title}</p>

      <div className="l2-post__info">
        <div className="l2-post__row">
          <span className="l2-post__k">공연 예정</span>
          <span className="l2-post__v">{post.when || '미정'}</span>
        </div>
        <div className="l2-post__row">
          <span className="l2-post__k">공연장</span>
          <span className="l2-post__v">{where}</span>
        </div>
        <div className="l2-post__row">
          <span className="l2-post__k">밴디 참가비</span>
          <span className="l2-post__v l2-post__v--accent">팀당 {man(post.feePerTeam)}</span>
        </div>
        <div className="l2-post__row">
          <span className="l2-post__k">모인 팀</span>
          <span className="l2-post__joined">
            <Dots filled={post.joined} total={post.need} />
            <span className="l2-post__v">
              {post.joined} / {post.need}팀
            </span>
          </span>
        </div>
      </div>

      {post.about && <p className="l2-post__about">{post.about}</p>}

      <div className="l2-post__actions">
        {mine ? (
          <>
            <Button variant="ghost" disabled={busy} onClick={() => navigate(`${P.recruitNew}?id=${post.id}`)}>
              수정
            </Button>
            {post.status === 'open' ? (
              <Button variant="ghost" disabled={busy} onClick={() => setAsking('close')}>
                모집 마감
              </Button>
            ) : (
              <Button
                variant="ghost"
                disabled={busy}
                onClick={() => {
                  setBusy(true)
                  void setRecruitOpen(post.id, true)
                    .then(onChanged)
                    .finally(() => setBusy(false))
                }}
              >
                다시 모집
              </Button>
            )}
            <Button variant="ghost" disabled={busy} onClick={() => setAsking('delete')}>
              지우기
            </Button>
          </>
        ) : (
          isManager && (
            // 제안을 주고받는 대화는 서버에 없습니다. 실제 글에서는 그 동아리
            // 페이지로 보내 교류 신청으로 잇습니다. 신청할 때 한마디를 적습니다
            <Button
              variant="ghost"
              onClick={() => navigate(DEMO ? P.chat(post.id) : P.club(post.clubId))}
            >
              {DEMO ? '제안 보내기' : '동아리 보고 교류 신청'}
            </Button>
          )
        )}
      </div>

      <Sheet
        open={asking !== null}
        title={asking === 'delete' ? '이 모집 글을 삭제할까요?' : '모집을 마감할까요?'}
        onClose={() => setAsking(null)}
      >
        <p className="l2-sheet__text">
          {asking === 'delete'
            ? '글이 완전히 삭제됩니다. 제안을 보낸 동아리도 이 글을 볼 수 없게 됩니다. 팀이 다 모였으면 삭제하지 말고 「모집 마감」을 눌러 주세요.'
            : '목록에서 빠지고 제안을 더 받지 않습니다. 글은 남아서 언제든 다시 모집할 수 있습니다.'}
        </p>
        <div className="l2-sheet__actions">
          <Button variant="ghost" onClick={() => setAsking(null)}>
            취소
          </Button>
          <Button
            variant={asking === 'delete' ? 'destroy' : 'danger'}
            disabled={busy}
            onClick={() => {
              const which = asking
              setBusy(true)
              const job = which === 'delete' ? deleteRecruit(post.id) : setRecruitOpen(post.id, false)
              void job
                .then(() => {
                  setAsking(null)
                  onChanged()
                })
                .finally(() => setBusy(false))
            }}
          >
            {asking === 'delete' ? '삭제' : '모집 마감'}
          </Button>
        </div>
      </Sheet>
    </div>
  )
}

const RecruitTab = () => {
  const navigate = useNavigate()
  const { isManager } = useRole()
  const { posts, offline, loading, reload } = useRecruitPosts()
  const { posts: ours, reload: reloadOurs } = useMyRecruitPosts()
  const myClubId = getMembership()?.clubId ?? ''
  /**
   * 운영진에게 권하는 동아리는 부원에게 권하는 것과 다릅니다. 부원에게는
   * 구경하고 팔로우할 곳을, 운영진에게는 **교류를 걸 수 있는 곳**을
   * 보여 줍니다. 그래서 우리 동아리와 이미 신청이 오갔거나 맺은 곳은 뺍니다.
   *
   * 적어 둔 추천은 데모에서만 섰고, 밖에서는 늘 「아직 추천할 동아리가
   * 없어요」 였습니다. 서버가 아는 것(학교 · 올린 공연 수)만 근거로 씁니다.
   */
  const { clubs: everyClub } = useClubDirectoryLoad(undefined, DEMO || !isManager)
  const mySchoolName = everyClub.find((c) => c.id === myClubId)?.school ?? ''
  const exchange = useExchange(isManager ? myClubId : undefined)
  /*
    전에는 이미 교류를 맺었거나 신청이 오간 곳을 뺐습니다. 동아리가 몇 곳
    없을 때는 그러면 목록이 텅 비어 「다른 동아리가 없다」 고 말했습니다 —
    있는데 안 보이니 고장 난 줄 압니다. 다 보여 주고 사이를 적습니다.
  */
  const STANDING: Record<string, string> = {
    connected: '교류 중',
    sent: '신청 보냄',
    incoming: '신청 받음',
  }
  const realSuggest = everyClub
    .filter((c) => c.id !== myClubId)
    .map((c) => {
      const same = !!mySchoolName && c.school === mySchoolName
      const standing = isManager ? STANDING[standingWith(exchange, c.id).kind] ?? '' : ''
      return {
        standing,
        id: c.id,
        name: c.name,
        initial: c.name.slice(0, 1),
        // 동아리가 올린 로고 — 없으면 첫 글자로 그립니다
        logo: c.logo,
        same,
        events: c.events ?? 0,
        lines: [
          same ? '같은 학교' : c.school ?? '',
          c.events ? `올린 공연 ${c.events}회` : '',
        ] as [string, string],
      }
    })
    // 아직 사이가 없는 곳 먼저, 같은 학교, 그다음 공연을 많이 올린 곳
    .sort(
      (a, b) =>
        Number(!b.standing) - Number(!a.standing) || Number(b.same) - Number(a.same) || b.events - a.events,
    )
    .slice(0, 8)
  const suggest = DEMO ? suggestedClubs : realSuggest

  const reloadBoth = () => {
    void reload()
    void reloadOurs()
  }

  /** 남이 올린 글 — 우리 글은 아래 「우리가 올린 글」 에 따로 섭니다 */
  const others = (posts ?? []).filter((p) => p.clubId !== myClubId)

  return (
    <>
      {loading && <p className="l2__empty">불러오는 중…</p>}
      {/* 서버에 못 닿은 것과 글이 없는 것은 다른 일입니다. 같은 말로
          적으면, 서버가 쉬는 동안 아무도 안 모집하는 줄 압니다 */}
      {!loading && offline && (
        <p className="l2__empty">서버에 연결되지 않아 모집 글을 불러오지 못했습니다.</p>
      )}
      {!loading && !offline && others.length === 0 && (
        <p className="l2__empty">
          {isManager
            ? '다른 동아리가 「함께 공연할 팀 구합니다」 글을 올리면 여기에 보입니다. 우리가 먼저 구하려면 아래 「모집 글 쓰기」 를 누르세요.'
            : '다른 동아리가 「함께 공연할 팀 구합니다」 글을 올리면 여기에 보입니다. 모집 글은 운영진이 씁니다.'}
        </p>
      )}

      <div className="l2__posts">
        {others.map((post) => (
          <RecruitCard key={post.id} post={post} mine={false} onChanged={reloadBoth} />
        ))}
      </div>

      {ours.length > 0 && (
        <>
          <div className="l2__gap-28" />
          <SectionHeader title="우리가 올린 글" aside={String(ours.length)} />
          <div className="l2__posts">
            {ours.map((post) => (
              <RecruitCard key={post.id} post={post} mine onChanged={reloadBoth} />
            ))}
          </div>
        </>
      )}

      {/*
        거리와 「작년 합동 이력」 은 적어 둔 값입니다. 셀 길이 아직
        없는데 그려 두면, 보는 사람은 밴디가 재어 본 줄 압니다.
      */}
      <div className="l2__gap-28" />
      <SectionHeader
        title={isManager ? '교류해 볼 동아리' : '이런 동아리도 있습니다'}
        aside="더보기"
        onAside={() => navigate(P.search)}
      />
      {suggest.length === 0 && (
        <p className="l2__empty">
          {isManager
            ? '밴디에 등록된 다른 동아리가 아직 없습니다. 동아리가 늘면 여기에 보입니다.'
            : '밴디에 등록된 다른 동아리가 아직 없습니다.'}
        </p>
      )}
      {/* 동아리 탭의 추천과 같은 줄입니다 (옆으로 넘깁니다). 전에 쓰던 틀 이름이
          스타일에서 빠진 뒤로 카드가 세로로 붙어 나왔습니다 */}
      <div className="l2__sug">
        {suggest.map((club) => (
          <div key={club.name} className="lui-card l2-sug">
            <span className="l2-sug__avatar">
              <Face initial={club.initial} src={'logo' in club ? (club.logo as string | undefined) : undefined} />
            </span>
            <span className="l2-sug__name">{club.name}</span>
            <span className="l2-sug__lines">
              {club.lines[0]}
              <br />
              {club.lines[1]}
            </span>
            {'standing' in club && typeof club.standing === 'string' && club.standing ? (
              <span className="lui-pill lui-pill--soft">{club.standing}</span>
            ) : null}
            {/* 단추에 「제안」 이라고 적어 놓고 동아리 페이지로 보냈습니다.
                제안을 보내는 길은 모집 글(S5)뿐이라, 하는 일에 이름을
                맞춥니다. id 도 이름이 아니라 동아리 id 를 씁니다 */}
            <Button variant="ghost" onClick={() => navigate(P.club(club.id))}>
              동아리 보기
            </Button>
          </div>
        ))}
      </div>

      {!DEMO && isManager && (
        <>
          <div className="l2__gap-28" />
          <SectionHeader title="교류 신청" />
          <button type="button" className="lui-card l2-door" onClick={() => navigate(P.connections)}>
            <span className="l2-door__title">받은 신청 · 보낸 신청 · 교류 중인 동아리</span>
            <span className="l2-door__sub">다른 동아리와 주고받은 교류 신청은 교류 화면에서 확인할 수 있습니다</span>
          </button>
        </>
      )}

      <div className="l2__gap-18" />
      {isManager ? (
        /* 규칙 1 — 이 화면의 유일한 기본 버튼 */
        <Button className="l2__write" onClick={() => navigate(P.recruitNew)}>
          모집 글 쓰기
        </Button>
      ) : (
        <p className="lui-note l2__note">모집 글은 운영진만 쓸 수 있습니다.</p>
      )}
    </>
  )
}

/* ── 받은 제안 (L2-b 304:2) ─────────────────────────── */
const ReceivedTab = () => {
  const navigate = useNavigate()
  const { isManager } = useRole()
  // 수락한 제안이 다시 「받은 제안」 으로 돌아오면 또 수락하게 됩니다 —
  // 상대 동아리에는 두 번 간 것으로 보입니다
  const [accepted, setAccepted] = useRemembered<string[]>('proposalsAccepted', [])
  const [confirming, setConfirming] = useState<string | null>(null)
  // 수락한 순간 이 화면 위에 「연결되었어요」 가 덮입니다 (C4)
  const [celebrating, setCelebrating] = useState<ReceivedProposal | null>(null)

  /*
    적어 둔 제안을 조건 없이 그렸습니다. 운영에서 오지도 않은 제안이
    「답을 기다리는 중」 으로 서 있었고, 수락을 누르면 없는 동아리와
    연결되었다고 했습니다. 서버의 inbox 와 아직 안 이어서, 지금은
    비어 있는 편이 맞습니다.
  */
  const inbox = DEMO ? receivedProposals : { waiting: [], past: [], notice: '' }

  const waiting = inbox.waiting.filter((p) => !accepted.includes(p.id))
  const past = [
    ...inbox.waiting
      .filter((p) => accepted.includes(p.id))
      .map((p) => ({ id: p.id, initial: p.initial, club: p.club, sub: p.title, state: '수락함' as const })),
    ...inbox.past,
  ]
  const target = inbox.waiting.find((p) => p.id === confirming)

  return (
    <>
      <SectionHeader title="응답 대기 중인 제안" aside={String(waiting.length)} />
      <div className="l2__gap-12" />
      {waiting.length === 0 ? (
        <p className="lui-note l2__note">응답 대기 중인 제안이 없습니다.</p>
      ) : (
        <div className="l2__posts">
          {waiting.map((p) => (
            <div key={p.id} className="lui-card l2-post">
              <button
                type="button"
                className="l2-post__open"
                onClick={() => navigate(P.proposal(p.id))}
              >
                <span className="l2-post__head">
                  <span className="l2-post__avatar">{p.initial}</span>
                  <span className="l2-post__who">
                    <span className="l2-post__club">{p.club}</span>
                    <span className="l2-post__clubsub">{p.clubSub}</span>
                  </span>
                  <span className={`lui-pill${p.badgeAccent ? '' : ' lui-pill--soft'}`}>
                    {p.badge}
                  </span>
                </span>
                <span className="l2-post__title">{p.title}</span>
                <span className="l2-post__info">
                  {p.terms.map((row) => (
                    <span key={row.k} className="l2-post__row">
                      <span className="l2-post__k">{row.k}</span>
                      <span className={`l2-post__v${row.accent ? ' l2-post__v--accent' : ''}`}>
                        {row.v}
                      </span>
                    </span>
                  ))}
                </span>
              </button>

              <div className="l2-post__actions">
                {/* 목록에는 기본 버튼을 두지 않습니다 — 검정 수락은 상세(S6)에만 */}
                {isManager && (
                  <Button variant="ghost" onClick={() => setConfirming(p.id)}>
                    수락
                  </Button>
                )}
                <Button variant="ghost" onClick={() => navigate(P.proposal(p.id))}>
                  자세히
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="l2__gap-28" />
      <SectionHeader title="지난 제안" aside={String(past.length)} />
      <div className="l2__gap-12" />
      {past.length === 0 && <p className="l2__empty">아직 주고받은 제안이 없습니다.</p>}
      <div className="lui-card l2__pastlist">
        {past.map((p) => (
          <button
            key={p.id}
            type="button"
            className="lui-row l2-pastrow"
            onClick={() => navigate(P.proposal(p.id))}
          >
            <span className="l2-post__avatar">{p.initial}</span>
            <span className="l2-post__who">
              <span className="l2-post__club">{p.club}</span>
              <span className="l2-post__clubsub">{p.sub}</span>
            </span>
            <span className={`lui-pill${p.state === '수락함' ? ' lui-pill--ink' : ' lui-pill--soft'}`}>
              {p.state}
            </span>
          </button>
        ))}
      </div>

      <div className="l2__gap-18" />
      {inbox.notice && <p className="lui-note l2__note">{inbox.notice}</p>}

      <Sheet open={!!target} title="이 제안을 수락할까요?" onClose={() => setConfirming(null)}>
        <p className="l2-sheet__text">
          {target?.club} 의 「{target?.title}」 을 수락합니다. 수락하면 상대 동아리에 바로 알림이 가고,
          대화방이 열립니다.
        </p>
        <div className="l2-sheet__actions">
          <Button variant="ghost" onClick={() => setConfirming(null)}>
            취소
          </Button>
          <Button
            onClick={() => {
              if (confirming) setAccepted([...accepted, confirming])
              setCelebrating(target ?? null)
              setConfirming(null)
            }}
          >
            수락하기
          </Button>
        </div>
      </Sheet>

      {celebrating && (
        <ConnectedResult
          overlay
          pair={[myClub.initial, celebrating.initial]}
          headline={[connectedLine(myClub.name, celebrating.club), '연결되었습니다']}
          onSeeRecord={() => navigate(P.connection(celebrating.id))}
          onSecondary={() => setCelebrating(null)}
        />
      )}
    </>
  )
}

/* ── 보낸 제안 (L2-c 305:2) ─────────────────────────── */
const SentTab = () => {
  const navigate = useNavigate()
  const [cancelled, setCancelled] = useState<string[]>([])
  const [confirming, setConfirming] = useState<string | null>(null)

  const sent = DEMO ? sentProposals : { waiting: [], answered: [], more: null }

  const waiting = sent.waiting.filter((p) => !cancelled.includes(p.id))
  const target = sent.waiting.find((p) => p.id === confirming)

  return (
    <>
      <SectionHeader title="응답 대기 중" aside={String(waiting.length)} />
      <div className="l2__gap-12" />
      {waiting.length === 0 ? (
        <p className="lui-note l2__note">응답 대기 중인 제안이 없습니다.</p>
      ) : (
        <div className="l2__posts">
          {waiting.map((p) => (
            <div key={p.id} className="lui-card l2-post">
              <button
                type="button"
                className="l2-post__open"
                onClick={() => navigate(P.proposal(p.id))}
              >
                <span className="l2-post__head">
                  <span className="l2-post__avatar">{p.initial}</span>
                  <span className="l2-post__who">
                    <span className="l2-post__club">{p.club}</span>
                    <span className="l2-post__clubsub">{p.clubSub}</span>
                  </span>
                  <span className="lui-pill lui-pill--soft">{p.badge}</span>
                </span>
                <span className="l2-post__title">{p.title}</span>
                <span className="l2-post__info">
                  {p.terms.map((row) => (
                    <span key={row.k} className="l2-post__row">
                      <span className="l2-post__k">{row.k}</span>
                      <span className={`l2-post__v${row.accent ? ' l2-post__v--accent' : ''}`}>
                        {row.v}
                      </span>
                    </span>
                  ))}
                </span>
              </button>

              <div className="l2-post__actions">
                <Button variant="ghost" onClick={() => setConfirming(p.id)}>
                  제안 취소
                </Button>
                <Button variant="ghost" onClick={() => navigate(P.chat(p.id))}>
                  대화
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="l2__gap-28" />
      <SectionHeader title="응답받은 제안" aside={String(sent.answered.length)} />
      <div className="l2__gap-12" />
      <div className="l2__posts">
        {sent.answered.map((p) => (
          <div key={p.id} className="lui-card l2-post">
            <button
              type="button"
              className="l2-post__open"
              onClick={() => navigate(P.proposal(p.id))}
            >
              <span className="l2-post__head">
                <span className="l2-post__avatar">{p.initial}</span>
                <span className="l2-post__who">
                  <span className="l2-post__club">{p.club}</span>
                  <span className="l2-post__clubsub">{p.clubSub}</span>
                </span>
                <span
                  className={`lui-pill${p.state === '수락됨' ? ' lui-pill--ink' : ' lui-pill--soft'}`}
                >
                  {p.state}
                </span>
              </span>

              {p.terms && (
                <span className="l2-post__info">
                  {p.terms.map((row) => (
                    <span key={row.k} className="l2-post__row">
                      <span className="l2-post__k">{row.k}</span>
                      <span className="l2-post__v">{row.v}</span>
                    </span>
                  ))}
                </span>
              )}
              {p.reply && <span className="l2-quote">“{p.reply}”</span>}
            </button>

            {p.state === '수락됨' && (
              <div className="l2-post__actions">
                <Button variant="ghost" onClick={() => navigate(P.show('glow'))}>
                  공연 보기
                </Button>
                <Button variant="ghost" onClick={() => navigate(P.chat(p.id))}>
                  대화
                </Button>
              </div>
            )}
          </div>
        ))}
      </div>

      <div className="l2__gap-12" />
      <button type="button" className="lui-card l2-more" onClick={() => navigate(P.search)}>
        <span className="l2-more__plus">+</span>
        <span className="l2-post__who">
          <span className="l2-post__club">{sent.more?.title ?? '다른 동아리 찾아보기'}</span>
          <span className="l2-post__clubsub">
            {sent.more?.sub ?? '등록된 동아리를 이름으로 찾습니다'}
          </span>
        </span>
        <Icon name="chevron-right" size={18} className="l2-more__chev" />
      </button>

      <div className="l2__gap-18" />
      <p className="lui-note l2__note">{sentProposals.notice}</p>

      <Sheet open={!!target} title="보낸 제안을 취소할까요?" onClose={() => setConfirming(null)}>
        <p className="l2-sheet__text">
          {target?.club} 에 보낸 「{target?.title}」 을 취소합니다. 상대 동아리 목록에서도 사라집니다.
        </p>
        <div className="l2-sheet__actions">
          <Button variant="ghost" onClick={() => setConfirming(null)}>
            닫기
          </Button>
          <Button
            variant="danger"
            onClick={() => {
              if (confirming) setCancelled((prev) => [...prev, confirming])
              setConfirming(null)
            }}
          >
            제안 취소
          </Button>
        </div>
      </Sheet>
    </>
  )
}

