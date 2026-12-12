import type { BandyUser } from '../../mocks/auth.ts'
import { needsOnboarding } from './kakao.ts'
import { takePick } from './pendingPick.ts'
import { takeReturn } from './returnTo.ts'
import { P } from '../paths.ts'

/**
 * 로그인을 마친 사람이 갈 곳 — 카카오 · 이메일 어느 쪽으로 들어와도 같습니다.
 *
 *   처음 온 사람            → 내 정보 적기 (그 뒤는 `S1bOnboarding` 이 정합니다)
 *   초대 링크로 온 사람      → 코드가 적힌 동아리 찾기
 *   공연 · 동아리를 열려던 사람 → 그 화면
 *   그 밖                   → 홈
 *
 * 전에는 가입 첫 화면에서 「동아리 운영진 / 일반 사용자」 를 먼저 고르게 했고,
 * 고른 쪽을 들고 다녔습니다. 부원은 어느 쪽인지 몰랐습니다. 이제 묻지 않고
 * 로그인부터 합니다.
 */
export function afterSignIn(user: BandyUser): string {
  if (needsOnboarding(user)) return P.onboarding()
  return takePick() ?? takeReturn() ?? P.home
}
