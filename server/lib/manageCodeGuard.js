import { verifyManageCode } from './bandyCore.js'
import { checkRateLimit, recordRateLimitFailure } from './rateLimit.js'

/*
  옛 운영진 코드 확인 — **동아리마다 틀린 횟수를 셉니다.**

  코드는 여섯 자리라 한 번에 맞히기는 어렵지만, 막는 장치가 없으면 몇 날
  며칠이고 계속 넣어 볼 수 있었습니다. IP 가 아니라 동아리로 세는 것은
  주소를 바꿔 가며 넣어도 같이 막히게 하려는 것입니다. 지금 앱의 운영진은
  로그인으로 들어오므로 이 길이 잠겨도 일이 멈추지 않습니다.
*/
const SCOPE = 'manage-code-club'
const WINDOW = { windowMs: 60 * 60 * 1000, maxFailures: 20 }

export async function manageCodeOk(clubId, code, storedHash) {
  if (!code) return false
  const limit = await checkRateLimit(SCOPE, clubId, WINDOW)
  if (!limit.allowed) return false
  if (verifyManageCode(clubId, code, storedHash)) return true
  await recordRateLimitFailure(SCOPE, clubId, WINDOW)
  return false
}
