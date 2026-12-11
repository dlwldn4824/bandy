import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Phone from '../components/Phone.tsx'
import TopBar from '../components/TopBar.tsx'
import TabBar from '../components/TabBar.tsx'
import SectionHeader from '../components/SectionHeader.tsx'
import ListRow from '../components/ListRow.tsx'
import Button from '../components/Button.tsx'
import Icon from '../components/Icon.tsx'
import MoreMenu from '../components/MoreMenu.tsx'
import { P } from '../paths.ts'
import { useMembers } from '../auth/members.ts'
import { useJoinInbox } from '../auth/joinInbox.ts'
import { useMembership } from '../auth/membership.ts'
import Sheet from '../components/Sheet.tsx'
import InviteSheet from '../clubs/InviteSheet.tsx'
import { freshClub, useIsDemoClub } from '../clubs/owner.ts'
import { useMyShows } from '../shows/myShows.ts'
import { showWhen } from '../calendar.ts'
import { STAGE, useStages } from '../shows/stage.ts'
import { clubConsole as c } from '../../mocks/bandyLight.ts'
import './S18Console.css'

/**
 * S18 공연 관리 — 운영진의 출발점.
 *
 * 입금 관리·입장 관리·정산 화면은 전부터 있었는데 서로의 ⋯ 메뉴로만 이어져 있어서,
 * 주소를 직접 치지 않으면 들어갈 길이 없었습니다. 이 화면이 그 입구입니다.
 * 마이 > 내 동아리와 동아리 상세의 ⋯ 에서 들어옵니다.
 */

const MenuRow = ({
  title,
  value,
  onClick,
}: {
  title: string
  value?: string
  onClick: () => void
}) => (
  <button type="button" className="s18-menu-row" onClick={onClick}>
    <span className="s18-menu-row__title">{title}</span>
    {value && <span className="s18-menu-row__value">{value}</span>}
    <Icon name="chevron-right" size={18} className="s18-menu-row__chev" />
  </button>
)

const TO: Record<(typeof c.menu)[number]['key'], string> = {
  joins: P.joinRequests,
  members: P.clubMembers,
  venues: P.openDays,
  teams: P.clubOps,
  // 「공연 당일」 은 다가오는 첫 공연을 엽니다. 전에는 인자가 없어
  // 기본값(멜로딕 glow)으로 갔습니다 — 다른 동아리도 거기로 갔습니다.
  run: P.run(c.upcoming[0]?.id ?? ''),
  deposits: P.deposits,
  entry: P.entry,
  settlement: P.settlement,
}

const S18Console = () => {
  const navigate = useNavigate()
  // 부원 수는 세어서 적습니다 — 목에 박아 두면 올리고 내려도 그대로입니다
  const { members, managers } = useMembers()
  const { pending } = useJoinInbox()
  // 공연이 지금 어디쯤인지 — 「입금 35/42」 만 있으면 아직 안 연 공연도 같아 보입니다
  const stageOf = useStages()
  /**
   * 머리에 쓰는 동아리는 **내 동아리**입니다 (M7).
   * 목에 「멜로딕 · 광운대」 가 박혀 있어서, 다른 동아리 운영진으로 들어와도
   * 멜로딕 운영 화면처럼 보였습니다. 아래 공연 목록은 아직 목이라 멜로딕
   * 것이지만, 적어도 이름이 거짓말을 하지는 않게 둡니다.
   */
  const { membership, memberships, switchMembership } = useMembership()
  const [switching, setSwitching] = useState(false)
  /**
   * 부원을 부르는 자리를 운영 화면에도 둡니다.
   *
   * 운영진이 하루에 한 번 여는 화면이 여기입니다. 「부원 0명」 을 보는 자리도
   * 여기고요. 보고 나서 부르려면 부원 화면까지 들어가야 했습니다.
   */
  const [inviting, setInviting] = useState(false)
  const club = membership?.kind === 'club' && membership.role === 'manager' ? membership : null
  /**
   * 적어 둔 공연·입금은 멜로딕 것입니다. 다른 동아리로 들어온 사람에게
   * 남의 42건을 보여 주느니 빈 화면이 낫습니다 — 그게 실제 모습입니다.
   */
  const demo = useIsDemoClub()
  /** 우리가 만든 공연이 먼저입니다 — 방금 만들었는데 안 보이면 안 만들어진 것입니다 */
  const made = useMyShows().map((show) => ({
    id: show.id,
    thumb: show.poster,
    title: show.title,
    when: `${showWhen(show.at)} · ${show.venue}`,
    at: show.at,
    paid: 0,
    total: 0,
    urgent: false,
  }))
  /*
    끝난 공연을 「끝난 공연」 칸으로 보냅니다.

    전에는 서버에서 온 공연을 전부 「다가오는 공연」에 넣고, 「끝난 공연」
    칸은 데모일 때만 채웠습니다. 실제 동아리에게 그 칸은 늘 비어 있었고,
    서버가 지난 공연을 빼고 주고 있었으니 아무도 눈치채지 못했습니다.
    Melodic 은 올린 공연 넷이 다 지난 것이어서 공연 관리가 통째로
    「아직 올린 공연이 없어요」로 떴습니다.

    가르는 기준은 제 날짜 계산이 아니라 stage.ts 의 단계입니다. 거기서
    이미 「날이 지났으면 무엇을 눌러 뒀든 정산」이라고 정하고 있어서,
    여기서 날짜를 또 따지면 두 곳의 기준이 어긋날 수 있습니다. 공연
    당일(today)은 아직 할 일이 남은 날이라 다가오는 쪽에 둡니다.

    끝난 쪽은 최근 것이 위로 옵니다 — 정산과 후기는 방금 끝난 공연에
    할 일이지, 재작년 공연에 할 일이 아닙니다.
  */
  const ended = made.filter((s) => stageOf(s) === 'settling')
  const upcoming = [...made.filter((s) => stageOf(s) !== 'settling'), ...(demo ? c.upcoming : [])]
  const past = [
    ...[...ended]
      .sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0))
      .map((s) => ({ ...s, state: STAGE[stageOf(s)].label })),
    ...(demo ? c.past : []),
  ]

  return (
    <Phone>
      {/* 마이에서 들어오는 자리입니다. 기록에 기대면 주소로 바로 들어온
          사람이 나갈 데가 없습니다 */}
      <TopBar
        title="공연 관리"
        back={P.me}
        right={
          <MoreMenu
            items={[
              { label: '공연 만들기', to: P.showNew },
              { label: '모집 글 쓰기', sub: '함께 공연할 팀 구하기', to: P.recruitNew },
            ]}
          />
        }
      />
      <div className="lui-body">
        <div className="s18">
          {/* 한 사람이 동아리를 둘 이상 운영할 수 있습니다 — 학교 동아리와
              직장인 밴드처럼. 둘 이상일 때만 바꾸는 자리를 둡니다. */}
          {memberships.length > 1 ? (
            <button
              type="button"
              className="s18__club s18__club--switch"
              onClick={() => setSwitching(true)}
            >
              {membership?.clubName ?? c.club.name}
              <Icon name="chevron-right" size={16} className="s18__club-chev" />
            </button>
          ) : (
            <p className="s18__club">{membership?.clubName ?? c.club.name}</p>
          )}
          <div className="s18__gap-6" />
          <p className="s18__line">
            {/* 셉니다 — 방금 만든 공연이 있는데 「없어요」 라고 하면 안 만들어진 줄 압니다 */}
            {demo
              ? c.summaryLine
              : upcoming.length === 0
                ? freshClub.shows
                : `다가오는 공연 ${upcoming.length}개`}
          </p>

          {/* 학교 딱지가 없으면 한 줄로 길을 둡니다. 막는 게 아니라 알려
              주는 것이라, 안 눌러도 동아리는 그대로 돌아갑니다. */}
          {membership?.kind === 'club' && !membership.verified && (
            <>
              <div className="s18__gap-22" />
              <button
                type="button"
                className="lui-card s18-verify"
                onClick={() => navigate(P.schoolVerify)}
              >
                <span className="s18-verify__title">학교 메일로 인증하기</span>
                <span className="s18-verify__sub">
                  학교 딱지가 붙으면 부원이 우리 동아리를 찾을 때 헷갈리지 않습니다.
                </span>
              </button>
            </>
          )}

          <div className="s18__gap-22" />
          <SectionHeader title="다가오는 공연" aside={String(upcoming.length)} />
          <div className="lui-card s18__group">
            {upcoming.length === 0 && (
              <div className="s18-empty">
                <p className="s18-empty__title">{freshClub.shows}</p>
                <p className="s18-empty__body">{freshClub.showsBody}</p>
              </div>
            )}
            {upcoming.map((show) => (
              <ListRow
                key={show.id}
                /* 포스터를 아직 안 올린 공연 — 남의 포스터를 빌려 쓰지 않습니다 */
                avatar={show.thumb ? <img src={show.thumb} alt="" /> : '공연'}
                title={show.title}
                sub={`${STAGE[stageOf(show)].label} · ${show.when}`}
                slot={
                  /* 아직 안 판 공연에 「입금 0/0」 은 셀 것이 없다는 뜻이 아닙니다 */
                  show.total > 0 ? (
                    /* 규칙 7 — 미입금이 남은 공연만 빨강 */
                    <span className={`lui-pill lui-pill--lg${show.urgent ? '' : ' lui-pill--outline'}`}>
                      입금 {show.paid}/{show.total}
                    </span>
                  ) : undefined
                }
                chevron
                onClick={() => navigate(P.showStage(show.id))}
              />
            ))}
          </div>

          <div className="s18__gap-26" />
          <SectionHeader title="끝난 공연" aside={String(past.length)} />
          <div className="lui-card s18__group">
            {past.length === 0 && <p className="s18-empty__line">{freshClub.past}</p>}
            {past.map((show) => (
              <ListRow
                key={show.id}
                /* 포스터를 아직 안 올린 공연 — 남의 포스터를 빌려 쓰지 않습니다 */
                avatar={show.thumb ? <img src={show.thumb} alt="" /> : '공연'}
                title={show.title}
                sub={show.when}
                slot={<span className="lui-pill lui-pill--lg lui-pill--outline">{show.state}</span>}
                chevron
                onClick={() => navigate(P.showStage(show.id))}
              />
            ))}
          </div>

          <div className="s18__gap-26" />
          <SectionHeader title="관리" />
          <div className="lui-card s18__menu">
            {c.menu.map((row) => (
              <MenuRow
                key={row.key}
                title={row.title}
                value={
                  row.key === 'members'
                    ? `${members.length}명 · 운영진 ${managers.length}명`
                    : row.key === 'joins'
                      ? pending.length > 0
                        ? `${pending.length}명 기다림`
                        : '없음'
                      : demo
                        ? row.value
                        : ''
                }
                onClick={() => navigate(TO[row.key])}
              />
            ))}
            {/* 부원을 부르는 길. 참여 코드를 여기서 바로 보여 주고 보냅니다 */}
            {club && (
              <MenuRow
                title="부원 부르기"
                value={`참여 코드 ${club.code}`}
                onClick={() => setInviting(true)}
              />
            )}
            {/* 소개·인스타·유튜브·창단 — 찾기 화면에서 두 동아리를 가르는 값입니다 */}
            <MenuRow
              title="동아리 소개"
              value=""
              onClick={() => navigate(P.clubProfile)}
            />
          </div>

          <div className="s18__gap-22" />
          <p className="s18__note">{c.note}</p>
        </div>
      </div>

      <Sheet open={switching} title="어느 동아리로 볼까요" onClose={() => setSwitching(false)}>
        <div className="s18-switch">
          {memberships.map((m) => (
            <button
              key={m.clubId}
              type="button"
              className={`s18-switch__row${m.clubId === membership?.clubId ? ' s18-switch__row--on' : ''}`}
              onClick={() => {
                switchMembership(m.clubId)
                setSwitching(false)
              }}
            >
              <span className="s18-switch__name">{m.clubName}</span>
              <span className="s18-switch__sub">
                {m.role === 'manager' ? '운영진' : '부원'}
                {m.verified ? ' · 학교 인증됨' : ''}
              </span>
            </button>
          ))}
        </div>
      </Sheet>

      {club && (
        <InviteSheet
          clubId={club.clubId}
          clubName={club.clubName}
          code={club.code}
          open={inviting}
          onClose={() => setInviting(false)}
        />
      )}

      {/* 규칙 1 — 이 화면의 기본 버튼은 「공연 만들기」 하나 */}
      <div className="lui-bottombar">
        <Button block onClick={() => navigate(P.showNew)}>
          공연 만들기
        </Button>
      </div>
      {/* 운영 화면의 집은 마이 > 운영입니다 — 들어온 길과 켜진 탭이 같아야 합니다 */}
      <TabBar active="my" />
    </Phone>
  )
}

export default S18Console
