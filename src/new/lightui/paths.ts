import type { JoinSide } from '../mocks/auth.ts'

/**
 * 라이트 UI 라우트.
 *
 * Figma 페이지 `앱 · 라이트 UI (레퍼런스 반영)` 의 프로토타입 연결 79개를
 * 그대로 옮긴 것이라, 화면에서 어디로 가는지는 Figma 와 1:1 입니다.
 * 기존 2025 공연 앱(/login, /dashboard …)과 섞이지 않게 전부 /ui 아래에 둡니다.
 */

export const P = {
  // 가입
  join: '/ui/join',                                     // S0 — 동아리/관객 고르기

  // 관객
  /** 고른 쪽을 ?as= 로 들고 갑니다 (S0 → S1 → S1b) */
  start: (as?: JoinSide) => (as ? `/ui/start?as=${as}` : '/ui/start'), // S1
  onboarding: (as?: JoinSide) =>
    as ? `/ui/start/profile?as=${as}` : '/ui/start/profile',  // 온보딩 (Figma 프레임 없음)
  kakaoReturn: '/ui/auth/kakao',                        // 카카오가 돌려보내는 자리
  /**
   * 우리 동아리 찾기 — 있으면 부원으로, 없으면 새로 만들기.
   *
   * `name` 은 등록 전 동아리 페이지에서 넘어올 때 씁니다. 거기서는 이름을
   * 이미 알고 있는데, 안 넘기면 보고 있던 사람이 그 이름을 다시 받아
   * 적어야 했습니다 — 한 글자만 달라도 다른 동아리가 생깁니다.
   */
  clubPick: (school?: string, name?: string) => {
    const q = [
      school ? `school=${encodeURIComponent(school)}` : '',
      name ? `name=${encodeURIComponent(name)}` : '',
    ].filter(Boolean)
    return q.length ? `/ui/start/club?${q.join('&')}` : '/ui/start/club'
  },
  clubJoinSent: '/ui/start/club/sent',                  // 신청 보냄 · 승인 대기
  /** 카카오 말고 하나 더 — 애플 4.8 과 심사자 로그인 때문에 필요합니다 */
  email: (as?: JoinSide) => (as ? `/ui/start/email?as=${as}` : '/ui/start/email'),
  home: '/ui',                                          // L1
  calendar: '/ui/calendar',                             // S23 월 단위 공연 일정
  map: '/ui/map',                                       // S2
  search: '/ui/search',                                 // S3
  show: (id: string) => `/ui/show/${id}`,              // D1
  book: (id: string) => `/ui/show/${id}/book`,         // D2
  deposit: (id: string) => `/ui/show/${id}/deposit`,   // D3
  ticket: (id: string) => `/ui/ticket/${id}`,          // D4
  tickets: '/ui/tickets',                               // S7
  /**
   * 찜한 공연 — 하트를 누른 것이 모이는 자리.
   *
   * 마이의 「찜한 공연」 줄은 여태 내 티켓으로 갔습니다. 찜은 공연 id 만
   * 기기에 남고, 그것을 모아 보는 화면이 없었기 때문입니다 (S24).
   */
  likes: '/ui/likes',                                   // S24
  notifications: '/ui/notifications',                   // S8
  notifySettings: '/ui/me/notifications',               // S8b 알림 수신 설정
  me: '/ui/me',                                         // S14
  // 가입할 때 쓰는 온보딩과 다른 화면입니다 — 적어 둔 값이 채워진 채로 뜹니다
  profile: '/ui/me/profile',                            // S14b
  /** 약관 · 개인정보 처리방침 · 환불 규정 — 스토어 심사에 반드시 필요합니다 */
  legal: (doc: 'terms' | 'privacy' | 'refund' = 'terms') => `/ui/legal/${doc}`, // S20
  blocked: '/ui/blocked',                               // S22 차단한 사람

  // 동아리
  clubs: '/ui/clubs',                                   // L2
  /** 모집 글 · 받은 제안 · 보낸 제안 — 동아리 탭에 있던 걸 운영 아래로 옮겼습니다 */
  clubOps: '/ui/console/teams',                         // S25
  /** 공연장이 비워 둔 날 — 동아리가 공연장을 찾는 쪽 */
  openDays: '/ui/console/venues',                       // S30
  /** 들어온 참여 신청 — 받아 줘야 부원이 생깁니다 */
  joinRequests: '/ui/console/joins',                    // S27
  /** 부원 목록과 운영진 권한 — 운영진은 둘 이상을 권합니다 */
  clubMembers: '/ui/console/members',                   // S26
  clubProfile: '/ui/console/profile',                   // S34 동아리 소개
  schoolVerify: '/ui/console/verify',                   // S33 학교 인증
  console: '/ui/console',                               // S18 운영진 출발점
  club: (id: string) => `/ui/club/${id}`,           // S4
  recruitNew: '/ui/recruit/new',                        // S5
  proposal: (id = '1') => `/ui/proposal/${id}`,         // S6
  chat: (id = '1') => `/ui/chat/${id}`,                 // S9
  showNew: '/ui/show/new',                              // S10
  /**
   * 이미 끝난 공연을 기록으로 올리는 길 — 같은 화면이 모양만 바꿉니다.
   *
   * 갓 들어온 동아리의 페이지는 그동안 해 온 공연이 하나도 없는 채로
   * 시작합니다. 처음 보는 사람에게는 활동이 없는 동아리로 읽힙니다.
   */
  showPast: '/ui/show/new?past=1',
  /** 올려 둔 공연의 정보를 고치기 — S10b */
  showEdit: (id: string) => `/ui/show/${id}/edit`,
  /** 공연이 지금 어디쯤인지 — 초안·팀 모으는 중·예매 중·마감 */
  showStage: (id: string) => `/ui/show/${id}/stage`,   // S28
  /** 이 공연을 누가 몇 장 예매했는지 — 운영진만 */
  showGuests: (id: string) => `/ui/show/${id}/guests`, // S35
  /** 이 공연에 서는 부원을 고르기 — 운영진만 */
  showCrew: (id: string) => `/ui/show/${id}/crew`,     // S36
  /**
   * 공연진이 보는 공연 정보 — 셋리스트·시간·공연장.
   *
   * 운영진 전용이 아닙니다. 서는 사람이면 열립니다(서버가 가립니다).
   */
  crewShow: (id: string) => `/ui/show/${id}/crew-show`, // S37
  run: (id: string) => `/ui/show/${id}/run`,            // S19 공연 당일 운영 (타임라인·공지)
  /** 입금 계좌 — 예매자가 돈을 보낼 곳. 없으면 예매를 못 엽니다 */
  bankAccount: '/ui/console/account',                   // S29
  deposits: '/ui/deposits',                             // S11
  settlement: '/ui/settlement',                         // S13

  /** 공연 당일 입장 관리 — 운영진이 QR 을 읽는 자리 */
  entry: '/ui/entry',                                   // S12

  /**
   * 밴디 운영자 — 동아리 생성 확인.
   * 탭에도 메뉴에도 없습니다. 주소를 아는 사람만 엽니다 (S32).
   */
  admin: '/ui/admin',

  // 초대
  invite: '/ui/invite',                                 // S15
  inviteSms: '/ui/invite/sms',                          // S16
  inviteCard: (code: string) => `/ui/i/${code}`,       // S17

  // 공연 당일 (티켓 구매 이후)
  live: (id: string) => `/ui/live/${id}`,                      // P1
  liveStore: (id: string) => `/ui/live/${id}/store`,           // P2
  liveEntered: (id: string) => `/ui/live/${id}/entered`,       // P3
  livePeople: (id: string) => `/ui/live/${id}/people`,         // P4
  liveTap: (id: string) => `/ui/live/${id}/tap`,               // P5
  liveGuestbook: (id: string) => `/ui/live/${id}/guestbook`,   // P6

  /**
   * 사람끼리 주고받는 명함 — 공연장에서 처음 만난 사람과.
   *
   * 코드 하나로 돕니다. QR 로 찍든 휴대폰을 맞대든 링크를 받든 받는 쪽은
   * 같은 자리로 옵니다 (`people/cards.ts`).
   */
  card: '/ui/card',                                     // P7 내 명함
  cardOf: (code: string) => `/ui/card/${code}`,        // P8 받은 명함

  // 연결
  connections: '/ui/connections',                       // C1
  connection: (id: string) => `/ui/connections/${id}`, // C2
  connectionStages: '/ui/connections/stages',           // C3
  connected: '/ui/connections/new',                     // C4
} as const
