/**
 * **데모는 꺼졌습니다.**
 *
 * 공연 42건·부원 다섯·입금 35건·정산 694,000원은 전부 적어 둔 값이었고,
 * 멜로딕 것이었습니다. 실제로 쓰는 사람에게 남의 숫자가 보이면 그 QR 을
 * 입구에서 내밀고, 그 계좌로 입금을 기다립니다.
 *
 * 함수를 지우지 않고 `false` 로 둡니다 — 호출하는 자리가 스무 곳이라
 * 한꺼번에 들어내면 어느 화면이 왜 비었는지 알 수 없게 됩니다. 빈 화면에
 * 쓸 말은 아래 `freshClub`·`freshVenue` 에 있습니다.
 */
export function useIsDemoClub() {
  return false
}

export function useIsDemoVenue() {
  return false
}

/** 갓 만든 동아리가 보게 되는 말 */
export const freshClub = {
  shows: '아직 올린 공연이 없어요.',
  showsBody: '아래 「공연 만들기」 로 첫 공연을 올리면 여기에 섭니다.',
  past: '끝난 공연이 아직 없어요.',
  deposits: '아직 입금 받을 예매가 없어요.',
  depositsBody: '공연을 올리고 예매가 들어오면 여기서 입금을 확인합니다.',
  settlement: '정산할 공연이 아직 없어요.',
  settlementBody: '공연이 끝나면 티켓 매출에서 수수료와 공연장 몫을 뺀 금액을 여기서 봅니다.',
  entry: '오늘 입장할 공연이 없어요.',
  entryBody: '공연 당일에 이 화면에서 QR 을 읽고 이름으로 찾습니다.',
  joins: '아직 들어온 신청이 없어요.',
  joinsBody: '마이 > 내 동아리의 참여 코드를 동아리 단톡에 올리면 여기로 신청이 들어옵니다.',
}

/** 갓 등록한 공연장이 보게 되는 말 */
export const freshVenue = {
  title: '아직 올린 날이 없어요',
  body: '비어 있는 날을 공개하면 동아리가 지원할 수 있습니다. 지원이 들어오면 여기서 수락합니다.',
}

/**
 * 티켓은 **사람** 것입니다.
 *
 * 적어 둔 티켓 다섯 장은 데모 계정(이지우) 것이었습니다. 어제 가입한
 * 사람에게 티켓이 없는 건 사실입니다 — 남의 티켓을 보여 주면 그 QR 을
 * 입구에서 내밀게 됩니다.
 */
export function isDemoUser() {
  return false
}
