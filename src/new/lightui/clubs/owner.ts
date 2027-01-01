import { useMembership } from '../auth/membership.ts'
import { getSession } from '../auth/kakao.ts'
import { mockKakaoUser } from '../../mocks/auth.ts'
import { DEMO } from '../demo.ts'

/**
 * 적어 둔 목에는 주인이 없습니다.
 *
 * 공연 42건·부원 다섯·입금 35건·정산 694,000원은 전부 **멜로딕 것**인데
 * 어디에도 그렇게 적혀 있지 않습니다. 그래서 블루노트를 새로 만들어
 * 들어가면 남의 예매 42건이 내 운영 화면에 뜹니다.
 *
 * 목을 동아리별로 늘리는 대신 **주인을 한 줄 적습니다.** 그리고 그 전에,
 * 데모가 켜져 있는지부터 봅니다 — 배포된 곳에서는 꺼져 있습니다(`demo.ts`).
 */

/** 적어 둔 목이 누구 것인지 */
const DEMO_CLUB_ID = 'melodic'

/** 지금 보고 있는 사람이 그 동아리 사람인가 */
export function useIsDemoClub() {
  const { membership } = useMembership()
  if (!DEMO) return false
  return (membership?.clubId ?? DEMO_CLUB_ID) === DEMO_CLUB_ID
}

/** 갓 만든 동아리가 보게 되는 말 */
export const freshClub = {
  shows: '아직 올린 공연이 없습니다.',
  showsBody: '오른쪽 위 「+ 공연 만들기」 를 누르시면 첫 공연이 여기에 표시됩니다.',
  past: '끝난 공연이 아직 없습니다.',
  deposits: '아직 입금 받을 예매가 없습니다.',
  depositsBody: '예매가 들어오면 통장을 보고 한 사람씩 확인합니다.',
  settlement: '정산할 공연이 아직 없습니다.',
  settlementBody: '공연을 올리고 예매를 받으면 공연마다 받은 금액이 여기에 정리됩니다.',
  entry: '오늘 입장할 공연이 없습니다.',
  entryBody: '공연 당일에 QR을 스캔하거나 이름으로 찾아 입장 처리합니다.',
  joins: '아직 들어온 신청이 없습니다.',
  // 다른 화면으로 가라고 하지 않습니다 — 아래 「부원 초대」 가 그 자리에 있습니다
  joinsBody: '초대 링크로 온 사람도, 동아리를 검색해 신청한 사람도 여기에 실명과 함께 표시됩니다.',
}

/**
 * 티켓은 **사람** 것입니다.
 *
 * 적어 둔 티켓 다섯 장은 데모 계정(이지우) 것입니다. 어제 가입한 사람에게
 * 티켓이 없는 건 사실입니다 — 남의 티켓을 보여 주면 그 QR 을 입구에서
 * 내밀게 됩니다.
 */
export function isDemoUser() {
  if (!DEMO) return false
  const me = getSession()
  return me === null || me.id === mockKakaoUser.id
}
