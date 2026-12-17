import posterGlow from './assets/poster-glow.jpg'
import posterCustom from './assets/poster-custom.jpg'
import posterNostalgic from './assets/poster-nostalgic.jpg'
import wall from './assets/wall.jpg'
import stage from './assets/chapter-stage.jpg'
import entry from './assets/chapter-entry.jpg'
import scHome from './assets/screens/home.jpg'
import scDetail from './assets/screens/detail.jpg'
import scTicket from './assets/screens/ticket.jpg'
import scConnect from './assets/screens/connect.jpg'
import scRecord from './assets/screens/record.jpg'
import ticketNostalgic from './assets/ticket-nostalgic.png'
import ticketCustom from './assets/ticket-custom.png'
import iphoneBezel from './assets/iphone-bezel.png'

export const photos = { wall, stage, entry }

/** Figma Community `iPhone mockups` 의 Space Black 베젤 — 화면 위에 그대로 얹습니다 */
export const bezel = iphoneBezel

/** 히어로 포스터 띠 — 우리가 실제로 올렸던 공연들입니다 */
export const posters = [
  { src: posterGlow, title: 'GLOW', sub: 'MELODIC · THEN, · THORNAPPME' },
  { src: posterCustom, title: 'CUSTOM', sub: 'lexsound × melodic' },
  { src: posterNostalgic, title: '향수어린 추억들', sub: 'melod.ic 두 번째 정기공연' },
  { src: wall, title: '지난 공연들', sub: '노원 대학가' },
]

/** 실제로 발행했던 티켓 두 장은 입장권 섹션에, 앱의 내 티켓 화면(screen)은 관객 섹션에 씁니다 */
export const tickets = {
  nostalgic: { src: ticketNostalgic, title: 'NOSTALG.IC', sub: 'melod.ic · 라디오가가' },
  custom: { src: ticketCustom, title: 'CUSTOM', sub: 'lexnsound × melodic · 얼라이브홀' },
  screen: scTicket,
}

export const soonTiles = [
  { title: '겨울의 소리', sub: '멜로딕 단독 공연 · 라디오가가' },
  { title: '3월 연합 공연', sub: '팀 구하는 중' },
]

/**
 * 가운데 고정된 폰 안에서 넘어가는 화면들.
 * 배포용 빌드를 390×845 로 띄워 찍은 실제 앱 화면입니다 (2026-12-18).
 * 공연은 실제로 열린 것이고, 예매자 · 모집 글 · 교류 횟수는 예시입니다.
 * 개발 서버로 찍으면 배포된 앱에 없는 견본 기능까지 찍힙니다.
 */
export const tour = [
  {
    src: scHome,
    side: 'l' as const,
    head: '이번 주엔 어디서 공연하지?',
    sub: '학교 밖에도 재밌는 공연은 많으니까. 가까운 공연부터 처음 보는 밴드의 무대까지.',
  },
  {
    src: scDetail,
    side: 'r' as const,
    head: '누가 나오는지, 어떤 공연인지.',
    sub: '함께하는 팀과 시간, 장소, 가격까지 한 화면에. 마음에 들면 친구한테 바로 공유할 수 있습니다.',
  },
  {
    src: scTicket,
    side: 'l' as const,
    head: '링크 하나로 예매하고, QR로 입장.',
    sub: '앱 설치 없이 로그인만 하면 예매할 수 있고, 공연 당일엔 폰으로 티켓을 보여 주면 끝.',
  },
  {
    src: scConnect,
    side: 'r' as const,
    head: '우리랑 같이 공연할래?',
    sub: '다른 학교 밴드여도 괜찮아. 서로 음악이 맞으면, 일단 얘기해 보는 거지. 화면 속 모집 글은 예시입니다.',
  },
  {
    src: scRecord,
    side: 'l' as const,
    head: '공연 끝나고도 또 만나자.',
    sub: '함께한 공연도, 서로 보러 간 공연도 기록으로 남습니다. 화면 속 횟수는 예시입니다.',
  },
]

/**
 * 이미 함께 공연해 온 동아리들.
 * 공연 횟수 같은 숫자는 확인된 값이 아직 없어서 넣지 않았습니다 — 학교만 적습니다.
 */
export const clubs = [
  { name: '멜로딕', uni: '광운대' },
  { name: '렉사', uni: '서울과기대' },
  { name: '하모닉', uni: '삼육대' },
  { name: '아카펠라', uni: '서울여대' },
  { name: '손아름', uni: '인덕대' },
  { name: '블루노트', uni: '광운대' },
  { name: '소리울', uni: '서울여대' },
]

/**
 * 랜딩에서 앱으로 보내는 주소.
 * 예전 앱은 전부 `/old` 아래로 내려갔고(커밋 5cdd985), 지금 쓰는 화면은 `/ui` 입니다.
 */
export const links = {
  shows: '/ui',             // 공연 둘러보기 — 라이트 UI 홈
  clubs: '/ui/clubs',       // 동아리 둘러보기 — 동아리 교류
  my: '/ui/tickets',        // 내 티켓
  console: '/ui/console',   // 운영진 허브(공연·입금·입장·교류) — 이미 쓰는 사람용
  /* 처음 온 사람은 로그인부터입니다. 고른 쪽을 ?as= 로 들고 가서 가입 단계가 갈라집니다.
     운영진인지 부원인지는 학교와 동아리 이름을 받은 뒤에 갈라집니다 (/ui/start/club). */
  joinClub: '/ui/start?as=club',
  joinAudience: '/ui/start?as=audience',
  joinPick: '/ui/start',
  contact: '/ui/me',        // 마이 — 「오류 · 문의하기」 가 있고 로그인 없이도 보낼 수 있습니다
  newShow: '/ui/show/new',  // 공연 올리기 — 바로 공연 만들기
}

/**
 * 확인된 숫자만 적습니다. 추정치나 목표치는 넣지 않습니다.
 * 바뀌면 이 블록만 고치면 페이지 전체에 반영됩니다.
 */
export const proof = [
  { n: '300명', label: '지금까지 공연을 보러 온 관객' },
  { n: '3회', label: 'BANDY로 치른 공연' },
  { n: '100만 원', label: '공연 한 번에 오간 결제액' },
  { n: '10곳+', label: '함께 공연해 온 밴드 동아리' },
]

/** 먼저 협력 의사를 밝힌 공연장 */
export const venues = ['홍대', '수락산']

/** 관객이 올 이유 — 티켓값은 우리가 실제로 받은 금액입니다 */
export const audienceReasons = [
  {
    head: '한 팀 보러 갔다가 네 팀을 봅니다.',
    body: '대학 밴드 공연은 보통 네다섯 팀이 함께합니다. 아는 밴드를 보러 갔다가 처음 보는 밴드까지 만날 수 있습니다.',
  },
  {
    head: '티켓은 5천 원에서 1만 원.',
    body: '지금까지 열린 공연의 티켓 가격입니다. 굿즈나 음료를 파는 공연이라면 예매할 때 함께 담을 수 있습니다.',
  },
  {
    head: '앵콜 곡에 투표할 수 있습니다.',
    body: '앵콜 투표를 여는 공연에서는 입장한 뒤 내 티켓에서 듣고 싶은 곡을 고를 수 있습니다. 마음에 든 밴드는 팔로우할 수 있습니다.',
  },
]

/** 팀 — 이 서비스를 누가 만들었는지 */
export const team = '8명이 외주 없이 직접 만들었고, 그중 5명은 무대에 서는 연주자입니다.'

/**
 * 공연장 문의처.
 * TODO: 실제 연락처로 바꿔 주세요 — 비어 있는 동안은 앱의 「오류 · 문의하기」 로 안내합니다.
 */
export const VENUE_CONTACT = ''

/** 02 Problem — 초안 문구 그대로 */
export const gripes = [
  { who: '밴드', text: '공연장을 빌리려니 돈이 부담되고,', note: '대관료 150만 원을 네다섯 팀이 나눠도 한 팀에 30만 원' },
  { who: '밴드', text: '같이 공연할 밴드를 찾으려니 아는 팀이 없고,', note: '선배가 아는 동아리, 작년에 한 번 섰던 무대가 전부' },
  { who: '관객', text: '공연을 혼자 가기엔 민망하고.', note: '공연에 관심 있는 동행을 구하긴 너무 어려운 일' },
]

/** * 05 교류 기록. 숫자는 예시입니다(화면에도 그렇게 적음). 확인된 값이 오면 바꾸고 「예시」 를 뗍니다.
 * 점수나 온도가 아니라 실제로 있었던 일만 셉니다. 활동이 없다고 깎이지도 않습니다.
 */
export interface Exchange {
  short: string
  name: string
  uni: string
  deg: number
  r: number
  together: number
  cheer: number
}

export const exchanges: Exchange[] = [
  { short: '렉', name: '렉사', uni: '서울과기대', deg: -66, r: 148, together: 3, cheer: 3 },
  { short: '하', name: '하모닉', uni: '삼육대', deg: -136, r: 156, together: 2, cheer: 2 },
  { short: '아', name: '아카펠라', uni: '서울여대', deg: -10, r: 172, together: 2, cheer: 1 },
  { short: '손', name: '손아름', uni: '인덕대', deg: 184, r: 148, together: 0, cheer: 3 },
  { short: '블', name: '블루노트', uni: '광운대', deg: 92, r: 162, together: 0, cheer: 1 },
  { short: '소', name: '소리울', uni: '서울여대', deg: 38, r: 182, together: 0, cheer: 0 },
]
