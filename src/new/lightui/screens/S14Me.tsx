import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Phone from '../components/Phone.tsx'
import TabBar from '../components/TabBar.tsx'
import SectionHeader from '../components/SectionHeader.tsx'
import ListRow from '../components/ListRow.tsx'
import ContactSheet from '../safety/ContactSheet.tsx'
import Face from '../components/Face.tsx'
import Icon from '../components/Icon.tsx'
import MoreMenu from '../components/MoreMenu.tsx'
import Sheet from '../components/Sheet.tsx'
import Button from '../components/Button.tsx'
import { P } from '../paths.ts'
import { getSession, signOut, KAKAO_DEFAULT_NAME } from '../auth/kakao.ts'
import DeleteAccount from '../auth/DeleteAccount.tsx'
import VerifyEmail from '../auth/VerifyEmail.tsx'
import VerifyPhone from '../auth/VerifyPhone.tsx'
import { useBlocked } from '../safety/report.ts'
import { useRole } from '../auth/role.ts'
import { getMemberships, useMembership } from '../auth/membership.ts'
import { useMembers, fetchLeavePlan, type LeavePlan } from '../auth/members.ts'
import { useClubJoin } from '../auth/clubJoin.ts'
import { useFollows } from '../clubs/follows.ts'
import { useLikes } from '../likes.ts'
import { useMyReservations } from '../tickets/reservations.ts'
import { isDemoUser } from '../clubs/owner.ts'
import { useClubLogos } from '../clubs/logos.ts'
import InviteSheet from '../clubs/InviteSheet.tsx'
import { myTickets } from '../../mocks/bandyLight.ts'
import { membersCopy } from '../../mocks/bandyLight.ts'
import { me } from '../../mocks/bandyLight.ts'
import { THEME_LABELS, useTheme, type ThemeMode } from '../theme.ts'
import AddToHome from '../install/AddToHome.tsx'
import './S14Me.css'
import { PEOPLE_ON } from '../people/enabled.ts'

/** S14 마이 — Figma 217:2 */
const MenuRow = ({
  title,
  value,
  onClick,
}: {
  title: string
  value?: string
  onClick?: () => void
}) => (
  <button type="button" className="s14-menu-row" onClick={onClick}>
    <span className="s14-menu-row__title">{title}</span>
    {value && <span className="s14-menu-row__value">{value}</span>}
    <Icon name="chevron-right" size={18} className="s14-menu-row__chev" />
  </button>
)

const MODES: ThemeMode[] = ['system', 'light', 'dark']

/**
 * 설정 줄이 어디로 가는지.
 *
 * 전에는 한 줄만 목적지가 있고 나머지는 눌러도 아무 일이
 * 없었습니다.
 *
 * 「공연장으로 등록하기」 도 여기 있었습니다. 공연장이라는 **사람 종류**를
 * 없애면서 같이 뺐습니다 — 공연장은 공연이 열리는 장소이지 가입하는
 * 사람이 아닙니다.
 *
 * 갈 데가 아직 없는 줄은 「준비 중」 이라고 말합니다. 눌러도 아무 일이
 * 없으면 고장으로 읽힙니다.
 */
const SETTING_TO: Record<string, string> = {
  /**
   * 한 줄이 두 사람 것이었습니다.
   *
   * 「계좌 · 환불 정보」 는 누구에게나 보이는데 누르면 운영진 전용 화면으로
   * 갔습니다. 관객이 누르면 「계좌 등록은 동아리 운영진만 할 수 있습니다」.
   * 이름은 **환불**이라고 해 놓고 화면은 동아리 **입금** 계좌라, 환불받을
   * 내 계좌를 찾던 사람은 두 번 틀립니다 — 막히고, 엉뚱한 데 왔고.
   *
   * 그래서 보는 사람에 따라 다른 줄을 둡니다.
   */
  '동아리 입금 계좌': P.bankAccount,
  '환불 안내': P.legal('refund'),
}

/**
 * 아직 갈 데가 없는 줄.
 *
 * 전에는 「준비 중」 이라고 적어 두고 누르면 안내를 띄웠습니다. 쓰려던
 * 사람은 한 번 누르고, 안 되는 걸 확인하고, 다음에 또 누릅니다. 이제
 * 줄 자체를 안 그립니다 — 생기면 그때 나타납니다.
 */
/*
  「문의하기」 가 여기 있었습니다. 누르면 「문의 창구를 준비 중입니다」 가
  떴는데, 밴디에는 문의 창구가 없으니 그 줄은 영영 준비 중입니다. 줄 자체를
  뺐습니다 — 없는 창구로 보내느니 안 보냅니다.

  칸은 남겨 둡니다. 갈 데가 생기기 전에 이름만 먼저 붙는 줄이 또 생기면
  여기에 적습니다.
*/
const SETTING_SOON: Record<string, string> = {}
const S14Me = () => {
  const navigate = useNavigate()
  const { mode, resolved, setMode } = useTheme()
  const { role, isManager } = useRole()
  const { membership, memberships, inClub, setMembership, switchMembership } = useMembership()
  const myClubs = memberships
  const [leaveOpen, setLeaveOpen] = useState(false)
  const [contactOpen, setContactOpen] = useState(false)
  // 마지막 운영진이 그냥 나가면 공연도 못 올리고 정산도 못 받는 동아리가 남습니다
  const { members, alone, handOverAndLeave } = useMembers()
  const [heir, setHeir] = useState<string | null>(null)
  const heirs = members.filter((m) => !m.me)
  /**
   * 나가면 동아리도 닫히는가.
   *
   * 서버가 세어 준 것이 참입니다. 안 붙어 있으면 명단만 보고 판단합니다 —
   * 넘길 사람이 아무도 없다는 건 곧 나 혼자라는 뜻입니다.
   */
  const [leavePlan, setLeavePlan] = useState<LeavePlan | null>(null)
  const closesClub = leavePlan?.closesClub ?? heirs.length === 0
  // 막는 건 넘길 상대가 실제로 있을 때만입니다
  const mustHandOver = !closesClub && isManager && alone
  /**
   * 보낸 신청 — 한 번 떠나면 돌아올 길이 없던 화면입니다.
   * 확인 코드(`BANDY-xxxxxx`)도 그 화면에만 있어서, 뒤로 나가면 끝이었습니다.
   */
  const sent = useClubJoin()
  /** 예매·찜·팔로우는 사람에게 붙습니다 — 적어 둔 수는 데모 계정 것입니다 */
  const mine = isDemoUser()
  /**
   * 「예매 · 찜 · 팔로우」 세 줄.
   *
   * 셋 다 적어 둔 수(`me.booking`)를 그대로 보여 주고 있었습니다. 팔로우한
   * 동아리가 둘인 사람에게도 0 이 떴고(적어 둔 8 은 데모 계정 것이라 가려
   * 놓고 그 자리를 0 으로 채웠습니다), 예매가 셋인 사람에게도 0건이었습니다.
   * 셋 다 실제로 세는 데서 가져옵니다.
   *
   * 가는 곳도 셋이 모두 내 티켓이었습니다 — 제목이 약속하는 곳으로 갑니다.
   */
  const { following } = useFollows()
  const { count: likeCount } = useLikes()
  /* 내 티켓 화면과 **같은 자리**에서 읽습니다 — 두 화면이 다른 수를 말하면
     어느 쪽이 참인지 알 수 없습니다 (`tickets/reservations.ts`) */
  const { items: myReservations } = useMyReservations()
  const demoTickets = mine
    ? myTickets.items.filter((t) => !myReservations.some((r) => r.eventId === t.id))
    : []
  const ticketCount = myReservations.length + demoTickets.length
  const [delOpen, setDelOpen] = useState(false)
  /** 동아리가 올린 로고 — 없으면 이름 첫 글자 (`clubs/logos.ts`) */
  const logoOf = useClubLogos()
  /**
   * 참여 코드는 **부를 때** 꺼냅니다.
   *
   * 「멜로딕 · 운영진 · 참여 코드 MELOJHWY」 처럼 목록에 늘 떠 있었습니다.
   * 코드는 부원을 받을 때 한 번 쓰는 값인데, 늘 보이면 어깨너머로도 보이고
   * 화면을 찍어 올릴 때도 같이 나갑니다. 운영진에게만 「부원 부르기」 를
   * 두고, 코드는 그 시트 안에 있습니다.
   */
  const [inviting, setInviting] = useState<string | null>(null)
  const invitingClub = myClubs.find((m) => m.clubId === inviting) ?? null
  const { count: blockedCount } = useBlocked()
  const [soon, setSoon] = useState<{ title: string; text: string } | null>(null)

  /**
   * 프로필은 적어 둔 목이 아니라 **이 사람의 세션**에서 읽습니다.
   *
   * 전에는 한양대 실용음악과로 막 가입한 사람에게도 「이지우 · 광운대학교 ·
   * jiwoo@kw.ac.kr」 이 떴습니다. 학교를 묻지 않은 직장인에게는 묻지도 않은
   * 학교가, 모든 사람에게는 남의 이메일이 보였습니다.
   */
  /* 시트를 열 때 물어봅니다 — 누른 뒤에 「동아리도 닫힙니다」 를 알면 늦습니다 */
  const leaveClubId = inClub ? (membership?.clubId ?? '') : ''
  useEffect(() => {
    if (!leaveOpen || !leaveClubId) return
    let alive = true
    void fetchLeavePlan(leaveClubId).then((plan) => {
      if (alive) setLeavePlan(plan)
    })
    return () => {
      alive = false
    }
  }, [leaveOpen, leaveClubId])

  const session = getSession()

  const shownName = session ? (session.nickname && session.nickname !== KAKAO_DEFAULT_NAME ? session.nickname : session.realName || '') : ''
  /** 운영하는 동아리가 하나라도 있는가 — 보고 있는 동아리가 아니라 사람 기준입니다 */
  const runsClub = getMemberships().some((m) => m.role === 'manager')
  const [verifying, setVerifying] = useState(false)
  const [verifyingPhone, setVerifyingPhone] = useState(false)
  /*
    가입할 때 묻는 항목은 계속 늘었습니다. 실명과 연락처를 묻기 전에 가입한
    사람은 그 칸이 비어 있고, 다시 물어볼 자리가 없었습니다. 빈 것만 알려
    프로필 수정으로 보냅니다. 항목이 늘면 여기에 한 줄 더 넣으면 됩니다.
  */
  const profileGaps = session
    ? [!session.realName?.trim() ? '실명' : null, !session.phone?.trim() ? '연락처' : null].filter(
        (x): x is string => x !== null,
      )
    : []
  const profileSub =
    [session?.school, session?.department].filter(Boolean).join(' · ') ||
    session?.email ||
    (session ? '프로필을 채워 주세요' : '카카오나 이메일로 시작할 수 있어요')

  return (
    <Phone>
      <div className="lui-body">
        <div className="s14">
          <div className="s14__gap-14" />
          <div className="s14__head">
            <h1 className="s14__title">마이</h1>
            <MoreMenu
              items={[
                { label: '프로필 수정', to: P.onboarding() },
                { label: '알림 수신 설정', to: P.notifySettings },
              ]}
            />
          </div>

          <div className="s14__gap-14" />
          <div className="lui-card s14__profile">
            <ListRow
              // 로그인은 했는데 이름을 아직 안 적은 사람이 있습니다 (이메일로
              // 막 들어와 온보딩을 건너뛴 경우). 그 사람에게 「로그인하기」 를
              // 보여 주면 이미 한 일을 또 하라는 말이 됩니다.
              avatar={
                <Face
                  initial={session?.initial || (session ? '·' : '?')}
                  src={session?.profileImage}
                />
              }
              // 카카오 기본 닉네임(「밴디 사용자」)이면 실명, 그것도 없으면 적어 달라고 합니다
              title={session ? shownName || '이름을 적어 주세요' : '로그인하기'}
              sub={profileSub}
              chevron
              /* 가입 온보딩이 아니라 고치기 화면으로. 이미 가입한 사람에게
                 「어디서 오셨어요?」 를 다시 묻고 동의까지 다시 받고 있었습니다 */
              onClick={() => navigate(session ? P.profile : P.join)}
            />
          </div>
          {profileGaps.length > 0 && (
            <button type="button" className="lui-card s14-gaps" onClick={() => navigate(P.onboarding())}>
              <span className="s14-gaps__main">
                <b>추가 정보 입력</b>
                <span>{profileGaps.join(' · ')} 항목이 비어 있습니다. 동아리 가입 신청과 예매 확인에 쓰입니다.</span>
              </span>
              <Icon name="chevron-right" size={16} className="s14-menu-row__chev" />
            </button>
          )}

          <div className="s14__gap-26" />
          {/* 적어 둔 목록의 길이가 아니라 실제 소속 수. 없으면 0 입니다 */}
          <SectionHeader title="내 동아리" aside={String(myClubs.length)} />
          <div className="lui-card s14__group">
            {/*
              적어 둔 목록이 아니라 실제 소속을 그립니다. **전부** 그립니다 —
              보고 있는 하나만 그리고 숫자도 늘 「1」 이었습니다. 두 동아리에
              들어 있어도 한쪽은 없는 것처럼 보였습니다.

              누르면 보고 있는 동아리도 그쪽으로 바뀝니다. 아래 「나가기」 와
              「공연 관리」 가 보고 있는 동아리를 보기 때문입니다.
            */}
            {myClubs.map((m) => (
              <ListRow
                key={m.clubId}
                avatar={<Face initial={m.clubName.slice(0, 1)} src={logoOf(m.clubId)} />}
                title={m.clubName}
                sub={m.role === 'manager' ? '운영진' : '부원'}
                slot={
                  m.role === 'manager' ? (
                    <button
                      type="button"
                      className="lui-pill lui-pill--lg lui-pill--outline"
                      onClick={(e) => {
                        e.stopPropagation()
                        setInviting(m.clubId)
                      }}
                    >
                      부원 부르기
                    </button>
                  ) : (
                    <span className="lui-pill lui-pill--lg">부원</span>
                  )
                }
                slotInteractive
                onClick={() => {
                  switchMembership(m.clubId)
                  navigate(P.club(m.clubId))
                }}
              />
            ))}
            {sent && (
              <ListRow
                avatar="…"
                title="보낸 신청"
                sub={
                  sent.state === 'pending'
                    ? sent.code
                      ? `확인 코드 ${sent.code}`
                      : `${sent.clubName} · 답을 기다리는 중`
                    : `${sent.clubName} · ${sent.state === 'approved' ? '받아 줬어요' : '거절됐어요'}`
                }
                slot={
                  sent.state === 'pending' ? (
                    <span className="lui-pill lui-pill--lg lui-pill--outline">기다리는 중</span>
                  ) : undefined
                }
                chevron
                onClick={() => navigate(P.clubJoinSent)}
              />
            )}
            {/* 동아리는 여러 곳에 들 수 있습니다. 전에는 하나 들면 이 줄이 사라져 두 번째를 넣을 길이 없었습니다 */}
            {(
              <ListRow
                avatar="+"
                title={inClub ? '다른 동아리 만들기 · 참여하기' : '동아리 만들기 · 참여하기'}
                sub="만들면 운영진, 코드로 찾아 신청하면 받아 준 뒤 부원이 됩니다"
                chevron
                onClick={() => navigate(P.clubPick())}
              />
            )}
            {/* 나가기는 맨 아래에 둡니다 — 동아리 줄 사이에 있으면 들어가려다 잘못 누릅니다. 누르면 한 번 더 묻습니다 */}
            {inClub && (
              <ListRow
                avatar="–"
                title="동아리에서 나가기"
                sub={
                  mustHandOver
                    ? '마지막 운영진이라 넘길 사람을 먼저 골라야 합니다'
                    : closesClub
                      ? '부원이 나 하나라 동아리도 같이 닫힙니다'
                      : '나가면 운영 화면이 닫히고 관객으로 돌아갑니다'
                }
                chevron
                onClick={() => setLeaveOpen(true)}
              />
            )}
          </div>

          {/*
            운영진의 입금 · 입장 · 공연 관리는 여기 있었습니다. 아래 막대의
            「운영」 탭으로 옮겼습니다 — 같은 줄을 두 군데 두면 어느 쪽이
            맞는지 헷갈립니다.
          */}

          <div className="s14__gap-26" />
          <SectionHeader title="예매" />
          <div className="lui-card s14__menu">
            {/* 적어 둔 수(`me.booking`)가 아니라 센 수입니다. 하나도 없으면
                「0건」 보다 「없음」 이 읽기 쉽습니다 — 아래 「차단한 사람」 과
                같은 규칙입니다 */}
            <MenuRow
              title="예매 내역"
              value={ticketCount > 0 ? `${ticketCount}건` : '없음'}
              onClick={() => navigate(P.tickets)}
            />
            <MenuRow
              title="찜한 공연"
              value={likeCount > 0 ? `${likeCount}개` : '없음'}
              onClick={() => navigate(P.likes)}
            />
            {/* 팔로우한 동아리는 동아리 탭에 모여 있습니다 */}
            <MenuRow
              title="팔로우한 동아리"
              value={following.length > 0 ? `${following.length}곳` : '없음'}
              onClick={() => navigate(P.clubs)}
            />
          </div>

          {/*
            내 명함과 친구 초대는 길이 하나씩뿐이었습니다. 명함은 공연 →
            공연 당일 → 사람 → 명함(네 번), 초대는 티켓의 ⋯ 메뉴 안(세 번).
            공연이 없는 날에는 명함을 만들 길이 아예 안 보였습니다.
          */}
          {session && (
            <>
              <div className="s14__gap-26" />
              <SectionHeader title={PEOPLE_ON ? '교류' : '초대'} />
              <div className="lui-card s14__menu">
                {PEOPLE_ON && (
                  <MenuRow title="내 명함" value="공연에서 주고받기" onClick={() => navigate(P.card)} />
                )}
                <MenuRow title="친구 초대" value="예매한 공연 링크 보내기" onClick={() => navigate(P.invite)} />
              </div>
            </>
          )}

          <div className="s14__gap-26" />
          <SectionHeader title="설정" />
          <div className="lui-card s14__menu">
            {/* 휴대폰 바탕에 아이콘을 두고 앱처럼 엽니다 — 이미 그렇게 열었으면 안 보입니다 */}
            <AddToHome />
            {/* 화면 테마 — 기본은 시스템 설정을 따릅니다 */}
            <div className="s14-theme-row">
              <div className="s14-theme-row__head">
                <span className="s14-theme-row__title">화면 테마</span>
                <span className="s14-theme-row__now">
                  {/* 「시스템 · 지금 라이트」 는 라이트를 고른 것과 같은 말로 읽힙니다.
                      따라가는 것과 고정하는 것이 다르다는 걸 문장으로 말합니다. */}
                  {mode === 'system'
                    ? `휴대폰 설정을 따라갑니다 · 지금은 ${THEME_LABELS[resolved]}`
                    : `항상 ${THEME_LABELS[mode]}`}
                </span>
              </div>
              <div className="lui-themepick" role="group" aria-label="화면 테마">
                {MODES.map((m) => (
                  <button
                    key={m}
                    type="button"
                    className={`lui-themepick__opt${m === mode ? ' lui-themepick__opt--on' : ''}`}
                    aria-pressed={m === mode}
                    onClick={() => setMode(m)}
                  >
                    {THEME_LABELS[m]}
                  </button>
                ))}
              </div>
            </div>
            {/* 권한은 고르는 값이 아니라 소속에서 나옵니다 (auth/membership.ts).
                예전에는 여기서 운영진·부원을 직접 바꿀 수 있었는데, 그러면
                아무나 운영진 화면을 열 수 있습니다. 지금 상태만 보여 줍니다. */}
            <div className="s14-theme-row">
              <div className="s14-theme-row__head">
                <span className="s14-theme-row__title">내 권한</span>
                <span className="s14-theme-row__now">
                  {role === 'manager'
                    ? '운영진 · 공연을 올리고 정산까지 할 수 있어요'
                    : role === 'member'
                      ? '부원 · 우리 공연과 내 순서를 봐요'
                      : '동아리에 속해 있지 않아요'}
                </span>
              </div>
            </div>
            {/*
              전화번호가 먼저입니다. 누구나 하는 확인은 이것 하나입니다 —
              메일함을 열어 코드를 찾는 것보다 문자가 빠릅니다. 공연이 미뤄질
              때 알림이 가는 번호라, 확인 안 된 채로 두면 「연락 못 받았다」 가
              됩니다.
            */}
            {session && (
              <MenuRow
                title="전화번호"
                value={
                  session.phoneVerifiedAt
                    ? session.phone || '확인함'
                    : session.phone
                      ? '확인 필요'
                      : '없음'
                }
                onClick={() => setVerifyingPhone(true)}
              />
            )}
            {/*
              메일 주소는 동아리 운영진에게만 확인을 청합니다. 정산과 환불처럼
              글로 남아야 하는 연락을 받는 사람이기 때문입니다. 관객과 부원에게는
              줄을 두지 않습니다 — 이미 메일을 적어 둔 사람(메일로 가입한 사람)
              에게만 그 주소를 보여 줍니다.
            */}
            {session && (runsClub || session.email) && (
              <MenuRow
                title="메일 주소"
                value={
                  session.emailVerifiedAt
                    ? session.email || '확인함'
                    : session.email || runsClub
                      ? '확인 필요'
                      : '없음'
                }
                onClick={() => setVerifying(true)}
              />
            )}
            {me.settings.map((raw) => {
              const row =
                raw.title === '계좌 · 환불 정보'
                  ? { ...raw, title: isManager ? '동아리 입금 계좌' : '환불 안내' }
                  : raw
              /* 갈 데가 없는 줄은 안 그립니다 — 누를 때마다 「준비 중」 만
                 돌려주는 줄이 자리를 차지하면 쓸 수 있는 줄이 밀립니다 */
              if (!SETTING_TO[row.title] && SETTING_SOON[row.title]) return null
              return (
              <MenuRow
                key={row.title}
                title={row.title}
                value={SETTING_TO[row.title] || !SETTING_SOON[row.title] ? row.value : '준비 중'}
                onClick={() => {
                  const to = SETTING_TO[row.title]
                  if (to) return navigate(to)
                  const text = SETTING_SOON[row.title]
                  if (text) setSoon({ title: row.title, text })
                }}
              />
              )
            })}
          </div>

          <div className="s14__gap-26" />
          <SectionHeader title="안전" />
          <div className="lui-card s14__menu">
            <MenuRow
              title="차단한 사람"
              value={blockedCount > 0 ? `${blockedCount}명` : '없음'}
              onClick={() => navigate(P.blocked)}
            />
            {/* 운영자 전화번호를 적는 대신 — 밴디 메일로 갑니다 */}
            <MenuRow title="오류 · 문의하기" onClick={() => setContactOpen(true)} />
          </div>

          <div className="s14__gap-26" />
          <SectionHeader title="약관과 정책" />
          <div className="lui-card s14__menu">
            {/* 알림 화면 아래에 「무엇을 받을지」 로 있던 토글입니다 */}
            <MenuRow title="알림 수신 설정" onClick={() => navigate(P.notifySettings)} />
            <MenuRow title="이용약관" onClick={() => navigate(P.legal('terms'))} />
            <MenuRow title="개인정보 처리방침" onClick={() => navigate(P.legal('privacy'))} />
            <MenuRow title="취소 · 환불 규정" onClick={() => navigate(P.legal('refund'))} />
          </div>

          {/* 계정 삭제는 앱 안에 있어야 합니다 (Apple 5.1.1(v)).
              되돌릴 수 없는 동작이라 다른 설정과 섞지 않고 맨 아래 따로 둡니다. */}
          <div className="s14__gap-26" />
          <SectionHeader title="계정" />
          <div className="lui-card s14__menu">
            <MenuRow
              title="로그아웃"
              onClick={() => {
                // signOut 이 주소를 통째로 다시 엽니다 — 화면만 옮기면
                // 모듈들이 읽어 둔 앞사람의 값이 메모리에 그대로입니다
                signOut(P.start())
              }}
            />
            <button type="button" className="s14-menu-row s14-menu-row--danger" onClick={() => setDelOpen(true)}>
              <span className="s14-menu-row__title">계정 삭제</span>
              <Icon name="chevron-right" size={18} className="s14-menu-row__chev" />
            </button>
          </div>

          <div className="s14__gap-26" />
          <p className="s14__version">{me.version}</p>
        </div>
      </div>
      <ContactSheet open={contactOpen} onClose={() => setContactOpen(false)} />
      <Sheet
        open={leaveOpen}
        title={
          closesClub
            ? membersCopy.closing.title
            : mustHandOver
              ? membersCopy.handover.title
              : '동아리에서 나갈까요?'
        }
        onClose={() => setLeaveOpen(false)}
      >
        {closesClub ? (
          /* 넘길 사람이 없으면 막지 않습니다 — 무슨 일이 생기는지 적고 보냅니다 */
          <>
            <p className="lui-menu__note">
              {membersCopy.closing.body(
                leavePlan?.clubName ?? membership?.clubName ?? '이 동아리',
                leavePlan?.eventCount ?? 0,
              )}
            </p>
            <div className="s14__leave">
              <Button variant="ghost" onClick={() => setLeaveOpen(false)}>
                그대로 두기
              </Button>
              <Button
                variant="danger"
                onClick={() => {
                  setMembership(null)
                  setLeaveOpen(false)
                }}
              >
                {membersCopy.closing.cta}
              </Button>
            </div>
          </>
        ) : mustHandOver ? (
          <>
            <p className="lui-menu__note">{membersCopy.handover.body}</p>
            {heirs.length > 0 && (
              <div className="s14__heirs">
                {heirs.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    className={`s14-heir${heir === m.id ? ' s14-heir--on' : ''}`}
                    onClick={() => setHeir(m.id)}
                    aria-pressed={heir === m.id}
                  >
                    <span className="s14-heir__avatar">{m.initial}</span>
                    <span className="s14-heir__main">
                      <span className="s14-heir__name">{m.name}</span>
                      <span className="s14-heir__sub">{m.sub}</span>
                    </span>
                    <span className="s14-heir__dot" aria-hidden />
                  </button>
                ))}
              </div>
            )}
            <div className="s14__leave">
              <Button variant="ghost" onClick={() => setLeaveOpen(false)}>
                그대로 두기
              </Button>
              {heirs.length > 0 && (
                <Button
                  variant="danger"
                  disabled={heir === null}
                  onClick={() => {
                    if (!heir) return
                    handOverAndLeave(heir)
                    setMembership(null)
                    setLeaveOpen(false)
                  }}
                >
                  {membersCopy.handover.cta}
                </Button>
              )}
            </div>
          </>
        ) : (
          <>
            <p className="lui-menu__note">
              {membership?.clubName} 에서 나갑니다. 운영 화면이 닫히고 관객으로 돌아갑니다. 참여 코드가
              있으면 언제든 다시 들어올 수 있어요.
            </p>
            <div className="s14__leave">
              <Button variant="ghost" onClick={() => setLeaveOpen(false)}>
                그대로 두기
              </Button>
              <Button
                variant="danger"
                onClick={() => {
                  setMembership(null)
                  setLeaveOpen(false)
                }}
              >
                나가기
              </Button>
            </div>
          </>
        )}
      </Sheet>
      <Sheet open={!!soon} title={soon?.title} onClose={() => setSoon(null)}>
        <p className="lui-menu__note">{soon?.text}</p>
        <Button block onClick={() => setSoon(null)}>
          확인
        </Button>
      </Sheet>

      {invitingClub && (
        <InviteSheet
          clubId={invitingClub.clubId}
          clubName={invitingClub.clubName}
          code={invitingClub.code}
          open={inviting !== null}
          onClose={() => setInviting(null)}
        />
      )}
      <VerifyEmail open={verifying} onClose={() => setVerifying(false)} />
      <VerifyPhone open={verifyingPhone} onClose={() => setVerifyingPhone(false)} />
      <DeleteAccount open={delOpen} onClose={() => setDelOpen(false)} />
      <TabBar active="my" />
    </Phone>
  )
}

export default S14Me
