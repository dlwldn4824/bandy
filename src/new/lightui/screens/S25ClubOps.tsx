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
import type { ReceivedProposal } from '../../mocks/bandyLight.ts'
import {
  myClub,
  receivedProposals,
  recruitPosts,
  sentProposals,
  suggestedClubs,
} from '../../mocks/bandyLight.ts'
import './L2Clubs.css'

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
  const allowed: TabKey[] = isManager ? ['recruit', 'received', 'sent'] : ['recruit', 'received']
  const tab: TabKey = asked && allowed.includes(asked) ? asked : 'recruit'

  const goTab = (next: TabKey) => {
    const q = new URLSearchParams(params)
    if (next === 'recruit') q.delete('tab')
    else q.set('tab', next)
    setParams(q)
  }

  const tabs: { key: TabKey; label: string }[] = [
    { key: 'recruit', label: '팀 구해요' },
    { key: 'received', label: DEMO ? `받은 제안 ${myClub.received}` : '받은 제안' },
    ...(isManager ? [{ key: 'sent' as TabKey, label: '보낸 제안' }] : []),
  ]

  return (
    <Phone>
      <TopBar title="함께 공연할 팀" back={P.console} />
      <div className="lui-body">
        <div className="l2">
          <div className="l2__gap-14" />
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

          {tab === 'recruit' && <RecruitTab />}
          {tab === 'received' && <ReceivedTab />}
          {tab === 'sent' && isManager && <SentTab />}
        </div>
      </div>
      <TabBar active="my" />
    </Phone>
  )
}

export default S25ClubOps

/* ── 팀 구해요 ──────────────────────────────────────── */
const RecruitTab = () => {
  const navigate = useNavigate()
  const { isManager } = useRole()
  const posts = DEMO ? recruitPosts : []
  const suggest = DEMO ? suggestedClubs : []

  return (
    <>
      {/*
        적어 둔 모집 글을 조건 없이 그리고 있었습니다. 운영에서 렉사·
        손아름 같은 없는 동아리가 「2팀 구해요」 하고 서 있었고, 제안을
        보내면 아무 데도 가지 않았습니다. 모집 글은 아직 서버에 길이
        없습니다 — 없다고 말하는 편이 낫습니다.
      */}
      {!DEMO && posts.length === 0 && (
        <p className="l2__empty">
          아직 올라온 모집 글이 없어요. 아래에서 먼저 올려 보세요.
        </p>
      )}
      <div className="l2__posts">
        {posts.map((post) => (
          <div key={post.id} className="lui-card l2-post">
            <div className="l2-post__head">
              <span className="l2-post__avatar">{post.initial}</span>
              <span className="l2-post__who">
                <span className="l2-post__club">{post.club}</span>
                <span className="l2-post__clubsub">{post.clubSub}</span>
              </span>
              <span className={`lui-pill${post.badgeAccent ? '' : ' lui-pill--soft'}`}>
                {post.badge}
              </span>
            </div>

            <p className="l2-post__title">
              {post.titleLines.map((line, i) => (
                <span key={line}>
                  {i > 0 && <br />}
                  {line}
                </span>
              ))}
            </p>

            <div className="l2-post__info">
              {post.info.map((row) => (
                <div key={row.k} className="l2-post__row">
                  <span className="l2-post__k">{row.k}</span>
                  <span className={`l2-post__v${row.accent ? ' l2-post__v--accent' : ''}`}>
                    {row.v}
                  </span>
                </div>
              ))}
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

            <div className="l2-post__actions">
              {/* 제안을 보내는 건 운영진 일입니다 */}
              {isManager && (
                <Button variant="ghost" onClick={() => navigate(P.chat(post.id))}>
                  제안 보내기
                </Button>
              )}
              <Button variant="ghost" onClick={() => navigate(P.proposal(post.id))}>
                자세히
              </Button>
            </div>
          </div>
        ))}
      </div>

      {/*
        거리와 「작년 합동 이력」 은 적어 둔 값입니다. 셀 길이 아직
        없는데 그려 두면, 보는 사람은 밴디가 재어 본 줄 압니다.
      */}
      <div className="l2__gap-28" />
      <SectionHeader title="이런 동아리는 어때요" aside="더보기" onAside={() => navigate(P.search)} />
      {suggest.length === 0 && <p className="l2__empty">아직 추천할 동아리가 없어요.</p>}
      <div className="l2__suggest">
        {suggest.map((club) => (
          <div key={club.name} className="lui-card l2-sug">
            <span className="l2-sug__avatar">{club.initial}</span>
            <span className="l2-sug__name">{club.name}</span>
            <span className="l2-sug__lines">
              {club.lines[0]}
              <br />
              {club.lines[1]}
            </span>
            {/* 단추에 「제안」 이라고 적어 놓고 동아리 페이지로 보냈습니다.
                제안을 보내는 길은 모집 글(S5)뿐이라, 하는 일에 이름을
                맞춥니다. id 도 이름이 아니라 동아리 id 를 씁니다 */}
            <Button variant="ghost" onClick={() => navigate(P.club(club.id))}>
              동아리 보기
            </Button>
          </div>
        ))}
      </div>

      <div className="l2__gap-18" />
      {isManager ? (
        /* 규칙 1 — 이 화면의 유일한 기본 버튼 */
        <Button className="l2__write" onClick={() => navigate(P.recruitNew)}>
          모집 글 쓰기
        </Button>
      ) : (
        <p className="lui-note l2__note">모집 글은 운영진만 쓸 수 있어요.</p>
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
      <SectionHeader title="답을 기다리는 제안" aside={String(waiting.length)} />
      <div className="l2__gap-12" />
      {waiting.length === 0 ? (
        <p className="lui-note l2__note">답을 기다리는 제안이 없어요.</p>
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
      {past.length === 0 && <p className="l2__empty">아직 주고받은 제안이 없어요.</p>}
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
          headline={[connectedLine(myClub.name, celebrating.club), '연결되었어요']}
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
      <SectionHeader title="답을 기다리는 중" aside={String(waiting.length)} />
      <div className="l2__gap-12" />
      {waiting.length === 0 ? (
        <p className="lui-note l2__note">보낸 뒤 답을 기다리는 제안이 없어요.</p>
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
      <SectionHeader title="답이 온 제안" aside={String(sent.answered.length)} />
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
          {target?.club} 에 보낸 「{target?.title}」 을 거둬들입니다. 상대 동아리 목록에서도 사라집니다.
        </p>
        <div className="l2-sheet__actions">
          <Button variant="ghost" onClick={() => setConfirming(null)}>
            그대로 두기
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

