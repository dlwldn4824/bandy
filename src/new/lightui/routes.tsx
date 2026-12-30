import { Navigate, Route } from 'react-router-dom'
import { PEOPLE_ON, SHAKE_ON } from './people/enabled.ts'
import { P } from './paths.ts'
import BackToLive from './people/BackToLive.tsx'
import ManagerOnly from './components/ManagerOnly.tsx'
import SignedInOnly from './components/SignedInOnly.tsx'
import SignedOutOnly from './components/SignedOutOnly.tsx'
import { getSession } from './auth/kakao.ts'
import { rememberEntry } from './auth/returnTo.ts'
import L1Home from './screens/L1Home.tsx'
import D1Show from './screens/D1Show.tsx'
import D2Book from './screens/D2Book.tsx'
import D3Deposit from './screens/D3Deposit.tsx'
import D4Ticket from './screens/D4Ticket.tsx'
import L2Clubs from './screens/L2Clubs.tsx'
import S18Console from './screens/S18Console.tsx'
import S25ClubOps from './screens/S25ClubOps.tsx'
import S29BankAccount from './screens/S29BankAccount.tsx'
import S26Members from './screens/S26Members.tsx'
import S27JoinRequests from './screens/S27JoinRequests.tsx'
import S28ShowStage from './screens/S28ShowStage.tsx'
import S30OpenDays from './screens/S30OpenDays.tsx'
import S32Admin from './screens/S32Admin.tsx'
import S33SchoolVerify from './screens/S33SchoolVerify.tsx'
import S34ClubProfile from './screens/S34ClubProfile.tsx'
import S19Run from './screens/S19Run.tsx'
import S4Club from './screens/S4Club.tsx'
import S5Recruit from './screens/S5Recruit.tsx'
import S6Proposal from './screens/S6Proposal.tsx'
import S9Chat from './screens/S9Chat.tsx'
import S10ShowNew from './screens/S10ShowNew.tsx'
import S10bShowEdit from './screens/S10bShowEdit.tsx'
import S11Deposits from './screens/S11Deposits.tsx'
import S13Settlement from './screens/S13Settlement.tsx'
import S12Entry from './screens/S12Entry.tsx'
import S1Start from './screens/S1Start.tsx'
import S1bOnboarding from './screens/S1bOnboarding.tsx'
import S14bProfile from './screens/S14bProfile.tsx'
import S1cKakaoReturn from './screens/S1cKakaoReturn.tsx'
import S1cClubPick from './screens/S1cClubPick.tsx'
import S1dClubSent from './screens/S1dClubSent.tsx'
import S3Search from './screens/S3Search.tsx'
import S7Tickets from './screens/S7Tickets.tsx'
import S35Guests from './screens/S35Guests.tsx'
import S36Crew from './screens/S36Crew.tsx'
import S37CrewShow from './screens/S37CrewShow.tsx'
import S8Notifications from './screens/S8Notifications.tsx'
import S8bNotifySettings from './screens/S8bNotifySettings.tsx'
import S14Me from './screens/S14Me.tsx'
import S24Likes from './screens/S24Likes.tsx'
import S20Legal from './screens/S20Legal.tsx'
import S21Email from './screens/S21Email.tsx'
import S22Blocked from './screens/S22Blocked.tsx'
import S15Invite from './screens/S15Invite.tsx'
import S16InviteSms from './screens/S16InviteSms.tsx'
import S17InviteCard from './screens/S17InviteCard.tsx'
import C1Connections from './screens/C1Connections.tsx'
import C2Relation from './screens/C2Relation.tsx'
import P1ShowLive from './screens/P1ShowLive.tsx'
import P2Preorder from './screens/P2Preorder.tsx'
import S29ShowExtras from './screens/S29ShowExtras.tsx'
import P3Entered from './screens/P3Entered.tsx'
import P4People from './screens/P4People.tsx'
import P5Shake from './screens/P5Shake.tsx'
import P6Guestbook from './screens/P6Guestbook.tsx'
import P7Card from './screens/P7Card.tsx'
import P8Met from './screens/P8Met.tsx'

/**
 * 라이트 UI 라우트 — 기존 2025 공연 앱과 섞이지 않게 전부 /ui 아래에 둡니다.
 * 화면 간 이동은 Figma 프로토타입 연결을 그대로 옮긴 것입니다 (paths.ts 참고).
 */
// 로그인 안 된 창이 처음 연 주소 — 로그인 뒤 돌아갈 자리입니다
rememberEntry(Boolean(getSession()))


export const lightUiRoutes = [
  // 약관 · 개인정보 · 환불, 이메일 로그인, 차단 목록 — 스토어 심사에 필요한 것들
  <Route key="ui-legal" path="/ui/legal/:doc" element={<S20Legal />} />,
  <Route key="ui-legal-i" path="/ui/legal" element={<S20Legal />} />,
  <Route key="ui-email" path="/ui/start/email" element={<SignedOutOnly><S21Email /></SignedOutOnly>} />,
  // 동아리로 들어온 사람은 온보딩 뒤 여기서 우리 동아리를 찾습니다
  <Route key="ui-clubpick" path="/ui/start/club" element={<S1cClubPick />} />,
  <Route key="ui-clubsent" path="/ui/start/club/sent" element={<S1dClubSent />} />,
  <Route key="ui-blocked" path="/ui/blocked" element={<S22Blocked />} />,
  <Route key="ui-home" path="/ui" element={<L1Home />} />,
  /*
    공연 상세는 로그인 없이 열립니다 (2026-12-14). 단톡에서 예매 링크를 누른
    관객이 공연을 보기도 전에 로그인 화면에 막혔습니다. 로그인은 「예매하기」
    를 누를 때 — 예매 화면(아래)이 로그인을 받고, 마치면 그 예매로 돌아옵니다.
    입금 안내와 티켓도 감싸지 않습니다 — 로그인 없이 예매해 둔 사람이 자기
    티켓을 못 열면 안 됩니다
  */
  <Route key="ui-show" path="/ui/show/:showId" element={<D1Show />} />,
  <Route key="ui-book" path="/ui/show/:showId/book" element={
      <SignedInOnly>
        <D2Book />
      </SignedInOnly>
    } />,
  <Route key="ui-deposit" path="/ui/show/:showId/deposit" element={<D3Deposit />} />,
  <Route key="ui-ticket" path="/ui/ticket/:showId" element={<D4Ticket />} />,
  <Route key="ui-map" path="/ui/map" element={<Navigate to="/ui?view=map" replace />} />,
  <Route key="ui-calendar" path="/ui/calendar" element={<Navigate to="/ui?view=calendar" replace />} />,
  <Route key="ui-clubs" path="/ui/clubs" element={<L2Clubs />} />,
  // 다른 운영 화면은 다 감싸 두고 여기만 열려 있었습니다. 그래서 부원이
  // 주소로 들어오면 화면은 열리는데 뒤로가기(P.console)가 게이트로 갔습니다 —
  // 들어온 적 없는 곳에서 「운영진만 할 수 있어요」 를 만납니다.
  <Route key="ui-bank" path="/ui/console/account" element={
      <ManagerOnly title="입금 계좌" what="계좌 등록">
        <S29BankAccount />
      </ManagerOnly>
    } />,
  <Route key="ui-clubops" path="/ui/console/teams" element={
      <ManagerOnly title="함께 공연할 팀" what="제안 주고받기">
        <S25ClubOps />
      </ManagerOnly>
    } />,
  <Route key="ui-show-stage" path="/ui/show/:showId/stage" element={
      <ManagerOnly title="공연 상태" what="공연 상태 바꾸기">
        <S28ShowStage />
      </ManagerOnly>
    } />,
  <Route key="ui-opendays" path="/ui/console/venues" element={
      <ManagerOnly title="공연장 찾기" what="공연장에 지원하기">
        <S30OpenDays />
      </ManagerOnly>
    } />,
  <Route key="ui-joins" path="/ui/console/joins" element={
      <ManagerOnly title="들어온 신청" what="참여 신청 관리">
        <S27JoinRequests />
      </ManagerOnly>
    } />,
  <Route key="ui-members" path="/ui/console/members" element={
      <ManagerOnly title="부원" what="부원 권한 바꾸기">
        <S26Members />
      </ManagerOnly>
    } />,
  <Route key="ui-console" path="/ui/console" element={
      <ManagerOnly title="운영" what="동아리 운영">
        <S18Console />
      </ManagerOnly>
    } />,
  <Route key="ui-club" path="/ui/club/:clubId" element={<S4Club />} />,
  <Route key="ui-recruit-new" path="/ui/recruit/new" element={
      <ManagerOnly title="모집 글 쓰기" what="모집 글 쓰기">
        <S5Recruit />
      </ManagerOnly>
    } />,
  <Route key="ui-proposal" path="/ui/proposal/:proposalId" element={<S6Proposal />} />,
  <Route key="ui-chat" path="/ui/chat/:chatId" element={<S9Chat />} />,
  <Route key="ui-show-new" path="/ui/show/new" element={
      <ManagerOnly title="공연 만들기" what="공연 만들기">
        <S10ShowNew />
      </ManagerOnly>
    } />,
  <Route key="ui-show-edit" path="/ui/show/:showId/edit" element={
      <ManagerOnly title="공연 정보 수정" what="공연 정보 수정">
        <S10bShowEdit />
      </ManagerOnly>
    } />,
  <Route key="ui-show-guests" path="/ui/show/:showId/guests" element={
      <ManagerOnly title="예매자" what="예매자 보기">
        <S35Guests />
      </ManagerOnly>
    } />,
  <Route key="ui-show-extras" path="/ui/show/:showId/extras" element={
      <ManagerOnly title="굿즈 · 음료 · 앵콜 투표" what="굿즈 · 음료 등록과 앵콜 투표 설정">
        <S29ShowExtras />
      </ManagerOnly>
    } />,
  <Route key="ui-show-crew" path="/ui/show/:showId/crew" element={
      <ManagerOnly title="공연진" what="공연진 정하기">
        <S36Crew />
      </ManagerOnly>
    } />,
  // 공연진이 보는 자리라 ManagerOnly 를 달지 않습니다. 운영진만 열리게 하면
  // 정작 서는 사람이 못 봅니다. 누가 볼 수 있는지는 서버가 가립니다
  // (`event-crew` → 명단에 없고 운영진도 아니면 403).
  <Route key="ui-crew-show" path="/ui/show/:showId/crew-show" element={<S37CrewShow />} />,
  <Route key="ui-run" path="/ui/show/:showId/run" element={
      <ManagerOnly title="공연 당일" what="공연 당일 운영">
        <S19Run />
      </ManagerOnly>
    } />,
  <Route key="ui-deposits" path="/ui/deposits" element={
      <ManagerOnly title="입금 관리" what="입금 관리">
        <S11Deposits />
      </ManagerOnly>
    } />,
  <Route key="ui-settlement" path="/ui/settlement" element={
      <ManagerOnly title="정산" what="정산 보기">
        <S13Settlement />
      </ManagerOnly>
    } />,
  // 밴디 운영자용 — 게이트를 달지 않았습니다. 가짜 자물쇠를 달면 막아 둔
  // 줄 알게 되고, 진짜로 막는 것은 서버가 붙을 때입니다
  <Route key="ui-club-profile" path="/ui/console/profile" element={<S34ClubProfile />} />,
  <Route key="ui-school-verify" path="/ui/console/verify" element={<S33SchoolVerify />} />,
  <Route key="ui-admin" path="/ui/admin" element={<S32Admin />} />,
  <Route key="ui-entry" path="/ui/entry" element={
      <ManagerOnly title="입장 관리" what="입장 관리">
        <S12Entry />
      </ManagerOnly>
    } />,
  // 「동아리 운영진 / 일반 사용자」 를 고르던 화면이 있던 자리. 이제 묻지 않고 로그인부터 합니다
  <Route key="ui-join" path="/ui/join" element={<Navigate to="/ui/start" replace />} />,
  <Route key="ui-start" path="/ui/start" element={<SignedOutOnly><S1Start /></SignedOutOnly>} />,
  <Route key="ui-onboarding" path="/ui/start/profile" element={<S1bOnboarding />} />,
  <Route key="ui-profile" path="/ui/me/profile" element={<S14bProfile />} />,
  <Route key="ui-kakao-return" path="/ui/auth/kakao" element={<S1cKakaoReturn />} />,
  <Route key="ui-search" path="/ui/search" element={<S3Search />} />,
  <Route key="ui-tickets" path="/ui/tickets" element={<S7Tickets />} />,
  <Route key="ui-likes" path="/ui/likes" element={<S24Likes />} />,
  <Route key="ui-notis" path="/ui/notifications" element={<S8Notifications />} />,
  <Route key="ui-noti-settings" path="/ui/me/notifications" element={<S8bNotifySettings />} />,
  <Route key="ui-me" path="/ui/me" element={<S14Me />} />,
  <Route key="ui-invite" path="/ui/invite" element={<S15Invite />} />,
  <Route key="ui-invite-sms" path="/ui/invite/sms" element={<S16InviteSms />} />,
  <Route key="ui-invite-card" path="/ui/i/:code" element={<S17InviteCard />} />,
  <Route key="ui-connections" path="/ui/connections" element={<C1Connections />} />,
  // 「교류 단계」 「연결됨」 화면은 뺐습니다. 옛 주소는 교류 기록(:id)으로 읽히지 않게 목록으로 돌립니다
  <Route key="ui-stages" path="/ui/connections/stages" element={<Navigate to="/ui/connections" replace />} />,
  <Route key="ui-connected" path="/ui/connections/new" element={<Navigate to="/ui/connections" replace />} />,

  // 공연 당일 (티켓 구매 이후)
  <Route key="ui-live" path="/ui/live/:showId" element={<P1ShowLive />} />,
  <Route key="ui-live-store" path="/ui/live/:showId/store" element={<P2Preorder />} />,
  <Route key="ui-live-entered" path="/ui/live/:showId/entered" element={<P3Entered />} />,
  // 명함 주고받기는 꺼 두었습니다(people/enabled.ts) — 주소로 와도 공연 화면으로 돌려보냅니다
  <Route key="ui-live-people" path="/ui/live/:showId/people" element={PEOPLE_ON ? <P4People /> : <BackToLive />} />,
  // 「명함 맞대기」 화면은 뺐습니다. 옛 주소는 사람 화면을 엽니다
  <Route key="ui-live-tap" path="/ui/live/:showId/tap" element={PEOPLE_ON ? <P4People /> : <BackToLive />} />,
  // 맞대고 흔들기 — 관객과 공연진이 같은 자리로 들어옵니다
  <Route key="ui-live-shake" path="/ui/live/:showId/shake" element={SHAKE_ON ? <P5Shake /> : <BackToLive />} />,
  <Route key="ui-live-guestbook" path="/ui/live/:showId/guestbook" element={<P6Guestbook />} />,
  // 명함 — 공연 밖에서도 엽니다. `?show=` 가 붙으면 어느 공연에서 만났는지 같이 남습니다
  <Route key="ui-card" path="/ui/card" element={PEOPLE_ON ? <P7Card /> : <Navigate to={P.home} replace />} />,
  <Route key="ui-card-of" path="/ui/card/:code" element={PEOPLE_ON ? <P8Met /> : <Navigate to={P.home} replace />} />,
  <Route key="ui-connection" path="/ui/connections/:relationId" element={<C2Relation />} />,
]
