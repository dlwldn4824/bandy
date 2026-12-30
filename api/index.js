import { handleVerifyAdminCodeRequest } from '../server/lib/verifyAdminCode.js'
import { handleGuestsRequest } from '../server/lib/guestsApi.js'
import { handleBookingInfoRequest } from '../server/lib/bookingInfoApi.js'
import { handlePerformanceDataRequest } from '../server/lib/performanceDataApi.js'
import { handleBookingsRequest } from '../server/lib/bookingsApi.js'
import { handleSendEmailRequest } from '../server/lib/sendEmailApi.js'
import { handleUserProfilesRequest } from '../server/lib/userProfilesApi.js'
import { handleDrinkOrdersRequest } from '../server/lib/drinkOrdersApi.js'
import { handleChatRequest } from '../server/lib/chatApi.js'
import { handleGuestbookRequest } from '../server/lib/guestbookApi.js'
import { handleSongCommentsRequest } from '../server/lib/songCommentsApi.js'
import { handleGamesRequest } from '../server/lib/gamesApi.js'
import { handleAnalyticsRequest } from '../server/lib/analyticsApi.js'
import { handleLoginTokensRequest } from '../server/lib/loginTokensApi.js'
import { handleClubsRequest } from '../server/lib/clubsApi.js'
import { handleClubEventsRequest } from '../server/lib/clubEventsApi.js'
import { handleClubJoinsRequest } from '../server/lib/clubJoinsApi.js'
import { handleClubConnectionsRequest } from '../server/lib/clubConnectionsApi.js'
import { handleClubRecruitsRequest } from '../server/lib/clubRecruitsApi.js'
import { handleSafetyRequest } from '../server/lib/safetyApi.js'
import { handleProfileCardsRequest } from '../server/lib/profileCardsApi.js'
import { handleVenueDaysRequest } from '../server/lib/venueDaysApi.js'
import { handleShowNoticesRequest } from '../server/lib/showNoticesApi.js'
import { handleShakeRequest } from '../server/lib/shakeApi.js'
import { handleOgTicketRequest, handleShowPreviewRequest } from '../server/lib/ogTicketApi.js'
import { handleClubPreviewRequest, handleSitemapRequest } from '../server/lib/seoPages.js'
import { handleKakaoAuthRequest } from '../server/lib/kakaoAuthApi.js'
import { handleEmailAuthRequest } from '../server/lib/emailAuthApi.js'
import { handleRemindCronRequest } from '../server/lib/bookingSms.js'
import { handleAutoDepositWebhook } from '../server/lib/autoDeposit.js'
import { handleDepositNoteRequest } from '../server/lib/depositNotes.js'

/**
 * Hobby 플랜 함수 개수 제한 대응 — /api/* → 이 단일 함수로 rewrite
 */
export default async function handler(req, res) {
  let route = ''

  const pathQuery = req.query?.path
  if (typeof pathQuery === 'string' && pathQuery.length > 0) {
    route = pathQuery.replace(/^\/+|\/+$/g, '')
  } else if (Array.isArray(pathQuery) && pathQuery.length > 0) {
    route = pathQuery.filter(Boolean).join('/')
  } else if (typeof req.url === 'string') {
    // fallback: /api/guests → guests
    const pathname = req.url.split('?')[0]
    route = pathname.replace(/^\/api\/?/, '').replace(/^\/+|\/+$/g, '')
  }

  const segments = route ? route.split('/').filter(Boolean) : []

  // 봇 스캔: /api/verify-admin-code/1234 → 404
  if (segments[0] === 'verify-admin-code' && segments.length > 1) {
    return res.status(404).json({ ok: false })
  }

  // 공연 링크 미리보기 그림 — /api/og/:eventId
  if (segments[0] === 'og') {
    return handleOgTicketRequest(req, res, segments[1])
  }

  // 메신저가 공연 링크를 읽어 갈 때 내주는 문서 — vercel.json 이 /ui/show/:id 에서 돌려보냅니다
  if (segments[0] === 'show-preview') {
    return handleShowPreviewRequest(req, res, segments[1])
  }

  // 검색 로봇이 동아리 화면을 읽어 갈 때 — vercel.json 이 /ui/club/:id 에서 돌려보냅니다
  if (segments[0] === 'club-preview') {
    return handleClubPreviewRequest(req, res, segments[1])
  }

  // 사이트맵 — 동아리와 공연을 데이터에서 바로 뽑습니다 (vercel.json 이 /sitemap.xml 에서 돌려보냅니다)
  if (segments[0] === 'sitemap') {
    return handleSitemapRequest(req, res)
  }

  // 이메일 로그인 — auth/email/send · auth/email/verify
  if (segments[0] === 'auth' && segments[1] === 'email') {
    return handleEmailAuthRequest(req, res, segments[2])
  }

  switch (segments.join('/')) {
    case 'auth/kakao':
      return handleKakaoAuthRequest(req, res)
    case 'verify-admin-code':
      return handleVerifyAdminCodeRequest(req, res)
    case 'guests':
      return handleGuestsRequest(req, res)
    case 'booking-info':
      return handleBookingInfoRequest(req, res)
    case 'performance-data':
      return handlePerformanceDataRequest(req, res)
    case 'bookings':
      return handleBookingsRequest(req, res)
    case 'send-email':
      return handleSendEmailRequest(req, res)
    case 'user-profiles':
      return handleUserProfilesRequest(req, res)
    case 'drink-orders':
      return handleDrinkOrdersRequest(req, res)
    case 'chat':
      return handleChatRequest(req, res)
    case 'guestbook':
      return handleGuestbookRequest(req, res)
    case 'song-comments':
      return handleSongCommentsRequest(req, res)
    case 'games':
      return handleGamesRequest(req, res)
    case 'analytics':
      return handleAnalyticsRequest(req, res)
    case 'login-tokens':
      return handleLoginTokensRequest(req, res)
    case 'clubs':
      return handleClubsRequest(req, res)
    case 'club-events':
      return handleClubEventsRequest(req, res)
    case 'club-joins':
      return handleClubJoinsRequest(req, res)
    case 'club-connections':
      return handleClubConnectionsRequest(req, res)
    case 'club-recruits':
      return handleClubRecruitsRequest(req, res)
    case 'safety':
      return handleSafetyRequest(req, res)
    case 'profile-cards':
      return handleProfileCardsRequest(req, res)
    case 'venue-days':
      return handleVenueDaysRequest(req, res)
    case 'show-notices':
      return handleShowNoticesRequest(req, res)
    case 'shake':
      return handleShakeRequest(req, res)
    // 하루 전 문자 — Vercel 크론이 하루 한 번 GET 으로 부릅니다 (vercel.json)
    case 'cron/remind':
      return handleRemindCronRequest(req, res)
    // 입금 자동 확인 — 페이싱크가 돈이 들어오면 여기로 알립니다
    case 'paysync/webhook':
      return handleAutoDepositWebhook(req, res)
    // 운영진 폰이 넘겨준 은행 입금 알림 — ?k=<열쇠>
    case 'deposit-note':
      return handleDepositNoteRequest(req, res)
    default:
      return res.status(404).json({ ok: false, error: 'not_found', route: segments.join('/') })
  }
}
