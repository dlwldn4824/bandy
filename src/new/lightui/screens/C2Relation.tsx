import { useNavigate, useParams } from 'react-router-dom'
import Phone from '../components/Phone.tsx'
import MoreMenu from '../components/MoreMenu.tsx'
import TopBar from '../components/TopBar.tsx'
import SectionHeader from '../components/SectionHeader.tsx'
import Cable from '../components/Cable.tsx'
import Button from '../components/Button.tsx'
import Face from '../components/Face.tsx'
import { P } from '../paths.ts'
import { DEMO } from '../demo.ts'
import { useMembership } from '../auth/membership.ts'
import { exchangeDate, useExchange } from '../clubs/exchange.ts'
import { useClubLogos } from '../clubs/logos.ts'
import { subjectParticle } from '../korean.ts'
import { relationEmptyLog, relationFor } from '../../mocks/bandyLight.ts'
import './C2Relation.css'

/**
 * C2 우리 사이 (관계 상세) — Figma 265:2
 *
 * 합동 공연·응원 방문·교류 모임을 세는 길은 아직 없습니다. 그래서 그
 * 숫자와 기록은 데모에서만 그리고, 데모 밖에서는 서버에 실제로 남아 있는
 * 것(누가 언제 신청했고 언제 수락했는지)만 그립니다. 전에는 데모가 꺼져
 * 있어도 적어 둔 관계가 그대로 떠서, 모르는 주소로 들어오면 「멜로딕 ×
 * 렉사」 가 열렸습니다.
 */
const C2Relation = () => (DEMO ? <DemoRelation /> : <RealRelation />)

/** 데모에서 그리는 적어 둔 관계 */
const DemoRelation = () => {
  const navigate = useNavigate()
  /*
    주소에 공연이 없을 때 데모 공연으로 떨어지고 있었습니다. 길이
    바뀌거나 주소가 모자라면 조용히 남의(적어 둔) 공연이 열립니다.
    없으면 없다고 해야 합니다.
  */
  const { relationId = '' } = useParams()
  // 밴드마다 다른 관계입니다 — 예전에는 어느 밴드를 눌러도 멜로딕 × 렉사가 나왔습니다
  const r = relationFor(relationId)

  return (
    <Phone>
      <TopBar
        fallback={P.connections} title={r.title}
        right={
          <MoreMenu
            items={[
              { label: '대화 열기', to: P.chat('1') },
              { label: '동아리 소개 보기', to: P.club(relationId) },
              {
                label: '신고하기',
                danger: true,
                note: '신고 내용은 운영팀만 봅니다. 상대 동아리에는 누가 신고했는지 전해지지 않습니다.',
              },
            ]}
          />
        }
      />
      <div className="lui-body">
        <div className="c2">
          <div className="c2__gap-14" />
          <div className="c2__hero">
            {/* 좌우 밴드 + 가운데 케이블. 선보다 아래 기록 배지가 주인공입니다. */}
            <div className="c2__cablerow">
              <span className="c2__band">
                <span className="c2__bubble c2__bubble--ours">{r.cable.left.initial}</span>
                <span className="c2__band-name">{r.cable.left.name}</span>
                <span className="c2__band-school">{r.cable.left.school}</span>
              </span>
              <Cable state="signal" width={212} className="c2__cable" />
              <span className="c2__band">
                <span className="c2__bubble c2__bubble--theirs">{r.cable.right.initial}</span>
                <span className="c2__band-name">{r.cable.right.name}</span>
                <span className="c2__band-school">{r.cable.right.school}</span>
              </span>
            </div>
            <p className="c2__caption">{r.caption}</p>
          </div>

          <div className="c2__gap-14" />
          <div className="c2__stats">
            {r.stats.map((s) => (
              <div key={s.k} className="c2__stat">
                <span className={`c2__stat-v${'accent' in s && s.accent ? ' c2__stat-v--accent' : ''}`}>
                  {s.v}
                </span>
                <span className="c2__stat-k">{s.k}</span>
              </div>
            ))}
          </div>

          <div className="c2__gap-26" />
          {/* 건수는 목록에서 셉니다 — 적어 둔 숫자와 목록이 어긋나던 적이 있습니다 */}
          <SectionHeader title="함께한 기록" aside={`${r.log.length}건`} />
          <div className="lui-card c2__log">
            {r.log.length === 0 && <p className="c2__empty">{relationEmptyLog}</p>}
            {r.log.map((row) => (
              <div key={row.title} className="c2-log">
                <span className={`c2-log__dot${row.strong ? ' c2-log__dot--on' : ''}`} />
                <span className="c2-log__main">
                  <span className="c2-log__title">{row.title}</span>
                  <span className="c2-log__sub">{row.sub}</span>
                </span>
                <span className="c2-log__at">{row.at}</span>
              </div>
            ))}
          </div>

          <div className="c2__gap-26" />
          <SectionHeader title="다음 연결" />
          <div className="lui-card c2__next">
            <div className="c2__next-main">
              <span className="c2__next-title">{r.next.title}</span>
              <span className="c2__next-sub">{r.next.sub}</span>
            </div>
            <div className="c2__next-actions">
              {/* 규칙 1 — 이 화면의 유일한 기본 버튼. Figma 가 평평하게 그렸습니다 */}
              <Button flat onClick={() => navigate(P.showNew)}>
                같이 지원하기
              </Button>
              <Button variant="ghost" onClick={() => navigate(P.chat('lexa'))}>
                대화
              </Button>
            </div>
          </div>

          <div className="c2__gap-14" />
          <p className="c2__notice">{r.notice}</p>
        </div>
      </div>
    </Phone>
  )
}

/** 데모 밖에서 그리는, 서버에 남아 있는 교류 한 건 */
const RealRelation = () => {
  const navigate = useNavigate()
  // 주소의 id 는 상대 동아리의 id 입니다
  const { relationId = '' } = useParams()
  const { membership } = useMembership()
  // 교류는 운영진이 맺습니다. 서버도 운영진에게만 목록을 줍니다
  const seat = membership?.role === 'manager' ? membership : null
  const exchange = useExchange(seat?.clubId)
  const logoOf = useClubLogos()

  const partner = exchange.partners.find((p) => p.clubId === relationId)
  const doc = partner
    ? [...exchange.received, ...exchange.sent].find((c) => c.id === partner.connectionId)
    : undefined

  if (seat && partner && doc) {
    const mine = seat.clubName
    const theirs = partner.clubName
    const asker = partner.incoming ? theirs : mine
    const answerer = partner.incoming ? mine : theirs
    const steps = [
      {
        strong: false,
        title: `${asker}${subjectParticle(asker)} 교류를 신청했습니다`,
        sub: doc.message,
        at: exchangeDate(doc.createdAt),
      },
      {
        strong: true,
        title: `${answerer}${subjectParticle(answerer)} 수락했습니다`,
        sub: '두 동아리 페이지의 교류 동아리에 서로 표시됩니다',
        at: exchangeDate(doc.respondedAt),
      },
    ]

    return (
      <Phone>
        <TopBar fallback={P.connections} title={`${mine} × ${theirs}`} />
        <div className="lui-body">
          <div className="c2">
            <div className="c2__gap-14" />
            <div className="c2__hero">
              <div className="c2__cablerow">
                <span className="c2__band">
                  <span className="c2__bubble c2__bubble--ours">
                    <Face initial={mine.slice(0, 1)} src={logoOf(seat.clubId)} />
                  </span>
                  <span className="c2__band-name">{mine}</span>
                </span>
                {/* 플러그가 맞물린 그림. 신호가 흐르는 그림은 합동 공연 몫이라 쓰지 않습니다 */}
                <Cable state="connected" width={212} className="c2__cable" />
                <span className="c2__band">
                  <span className="c2__bubble c2__bubble--theirs">
                    <Face initial={theirs.slice(0, 1)} src={logoOf(partner.clubId)} />
                  </span>
                  <span className="c2__band-name">{theirs}</span>
                </span>
              </div>
              <p className="c2__caption">
                {partner.since ? `${exchangeDate(partner.since)}부터 교류하고 있습니다` : '교류하고 있습니다'}
              </p>
            </div>

            <div className="c2__gap-26" />
            <SectionHeader title="교류 기록" />
            <div className="lui-card c2__log">
              {steps.map((row) => (
                <div key={row.title} className="c2-log">
                  <span className={`c2-log__dot${row.strong ? ' c2-log__dot--on' : ''}`} />
                  <span className="c2-log__main">
                    <span className="c2-log__title">{row.title}</span>
                    {row.sub && <span className="c2-log__sub">{row.sub}</span>}
                  </span>
                  <span className="c2-log__at">{row.at}</span>
                </div>
              ))}
            </div>

            <div className="c2__gap-26" />
            <Button block flat onClick={() => navigate(P.club(partner.clubId))}>
              {theirs} 동아리 페이지 보기
            </Button>

            <div className="c2__gap-14" />
            <p className="c2__notice">교류 해제는 「우리의 연결」 에서 할 수 있습니다.</p>
          </div>
        </div>
      </Phone>
    )
  }

  /*
    그릴 교류가 없는 경우입니다. 지어내지 않고 까닭을 말합니다. 못 물어본
    것과 없는 것은 다른 말로 둡니다 (`useExchange` 의 `off`).
  */
  const waiting = Boolean(seat) && exchange.state === 'loading'
  const unread = Boolean(seat) && exchange.state === 'off'
  const myClub = membership ? { id: membership.clubId, name: membership.clubName } : null

  return (
    <Phone>
      <TopBar fallback={P.connections} title="우리 사이" />
      <div className="lui-body">
        <div className="c2">
          <div className="c2__gap-14" />
          {waiting ? (
            <p className="c2__empty">교류 동아리를 불러오는 중…</p>
          ) : unread && myClub ? (
            <div className="lui-card c2__none">
              <p className="c2__none-title">교류 기록을 불러오지 못했습니다</p>
              <p className="c2__none-body">
                맺어 둔 교류는 그대로 있습니다. 수락된 교류는 {myClub.name} 동아리 페이지에서도 볼
                수 있습니다.
              </p>
              <Button block variant="ghost" onClick={() => void exchange.reload()}>
                다시 불러오기
              </Button>
              <Button block variant="ghost" onClick={() => navigate(P.club(myClub.id))}>
                {myClub.name} 페이지 보기
              </Button>
            </div>
          ) : seat ? (
            <div className="lui-card c2__none">
              <p className="c2__none-title">교류 중인 동아리가 아닙니다</p>
              <p className="c2__none-body">
                이 주소의 동아리와는 맺은 교류가 없습니다. 교류 중인 동아리와 주고받은 신청은
                「우리의 연결」 에 모여 있습니다.
              </p>
              <Button block variant="ghost" onClick={() => navigate(P.connections)}>
                우리의 연결 보기
              </Button>
            </div>
          ) : myClub ? (
            <div className="lui-card c2__none">
              <p className="c2__none-title">운영진에게 열리는 화면입니다</p>
              <p className="c2__none-body">
                교류는 동아리 운영진이 맺습니다. {myClub.name}의 교류 동아리는 동아리 페이지에서 볼
                수 있습니다.
              </p>
              <Button block variant="ghost" onClick={() => navigate(P.club(myClub.id))}>
                {myClub.name} 페이지 보기
              </Button>
            </div>
          ) : (
            <div className="lui-card c2__none">
              <p className="c2__none-title">교류 기록이 없습니다</p>
              <p className="c2__none-body">
                교류는 동아리끼리 맺습니다. 지금은 들어가 있는 동아리가 없습니다.
              </p>
              <Button block variant="ghost" onClick={() => navigate(P.clubs)}>
                동아리 둘러보기
              </Button>
            </div>
          )}
        </div>
      </div>
    </Phone>
  )
}

export default C2Relation
