# 그려만 두고 하는 길이 없던 자리 — 전수

2026-12-12. `src/new/lightui` 의 화면을 실제로 눌러 보고, `server/lib/*.js` 의
액션을 전수 조사해 **부르는 사람이 없는 서버** 와 **갈 데가 없는 버튼** 을
맞춰 본 표입니다.

조사 방법은 셋입니다.

1. `grep -n "case '" server/lib/*.js` 로 서버 액션을 다 뽑고, 그 이름을
   `src/new/lightui` 전체에서 찾습니다. 안 나오면 부르는 사람이 없는 것입니다.
2. 서버가 몸통에서 읽는 칸(`body.xxx`)을 다 뽑고, 그 칸을 채우는 입력이
   화면에 있는지 봅니다. 없으면 「화면이 묻지 않는 값」 입니다.
3. 운영진 쪽으로 들어오는 것(예매·입금·가입·교류·지원)마다 **처리하는 화면**
   이 있는지 봅니다. 없으면 들어와서 쌓이기만 합니다.

## 고친 것

| 화면 | 없던 것 | 서버에 있던 것 | 고침 |
| --- | --- | --- | --- |
| `L3Venue` 공연장 | 빈 날을 올리는 길이 **설명 시트뿐**. 지원 팀 목록은 적어 둔 값, 수락·거절은 이 기기 localStorage. 「상대 동아리에도 알림이 갑니다」 는 사실이 아니었습니다 | **아무것도 없었습니다** — 밴디의 핵심 고리인데 서버가 통째로 없었습니다 | `server/lib/venueDaysApi.js` 를 새로 만들고 화면을 다시 썼습니다. 날 올리기·조건 수정·공개 내리기·지우기, 들어온 지원 수락·거절이 전부 서버에 남습니다 |
| `S30OpenDays` 동아리 | 빈 날 다섯 개가 **적어 둔 값**, 「지원하기」 는 기기 안에만 남아 공연장에 안 닿았습니다 | 같음 (없었습니다) | 같은 서버를 읽습니다. 지원·거두기가 진짜로 가고, 공연장이 답하면 수락·거절로 바뀝니다 |
| `shows/applications.ts` | 머리말에 「받는 쪽과 이으려면 서버가 있어야 합니다」 라고 적힌 기기 전용 저장소 | 같음 | `venues/days.ts` 위의 얇은 층으로 바꿨습니다. 쓰는 쪽 모양은 그대로 둬서 부르는 화면은 안 고쳤습니다 |
| `P7Card` 내 명함 *(새 화면)* | **화면이 아예 없었습니다** | `profileCardsApi` 의 다섯 액션 전부 — 부르는 사람이 0 | `/ui/card` 를 만들었습니다. 명함 만들기·고치기, QR, 공유 코드, 코드로 연결, 주고받은 사람 목록 |
| `P8Met` 받은 명함 *(새 화면)* | 같음 | `get-card` · `exchange` | `/ui/card/:code`. 주인이 열어 둔 연락처만 보이고, 「명함 주고받기」 가 진짜 교환을 만듭니다 |
| `P4People` 주변 사람 | 사람 목록이 적어 둔 값, 「오늘 남긴 연결」 숫자도 적어 둔 값 — 연결을 **맺는 길이 없었습니다** | 같음 (`profileCardsApi`) | 적어 둔 사람은 데모에서만. 「주고받은 명함」 을 서버에서 읽고, 내 명함으로 가는 길을 얹었습니다 |
| `P5Tap` 탭 | NFC 를 읽으면 **아무것도 저장하지 않고** 동아리 화면으로 갔습니다 | 같음 | NDEF 를 풀어 코드를 읽고 받은 명함 화면으로 갑니다. NFC 가 없는 기기용으로 코드 입력도 뒀습니다 |
| `P2Preorder` 선주문 | 「12,000원 추가하기」 가 **아무 데도 더하지 않고** 화면만 넘겼습니다 | `drinkOrdersApi` 는 2025년 그 공연 하나에 맥주·모히또 3,500원으로 박혀 있고, 동아리가 메뉴를 정하는 화면이 없습니다 | 담은 것이 어디까지 가는지 그대로 적었습니다. 「선주문은 아직 받지 않습니다」 |
| `S19Run` 공연 당일 | 「공지 쓰기」 가 **화면 상태에만** 남아 새로 고치면 사라졌습니다. 시트에는 「올리면 참여 동아리 모두에게 알림이 갑니다」 | 없었습니다 | `server/lib/showNoticesApi.js` 를 만들어 공지가 남습니다. 알림 길은 없으니 글자도 사실대로 바꿨습니다 |
| `mocks/bandyLight.ts` | 「공연장이 수락하면 알림이 와요」 · 「서로 수락하면 다음 공연 알림으로 이어져요」 — 둘 다 없는 기능 | — | 지금 되는 것만 적었습니다 |

## 다른 세션이 들고 있어 손대지 않은 것

| 자리 | 없던 것 | 들고 있는 세션 |
| --- | --- | --- |
| `D2Book` · `D3Deposit` · `tickets/reservations.ts` | 예매·입금 | 예매 (PR 머지됨) |
| `S11Deposits` · `S12Entry` · `S18Console` · `S28ShowStage` | 입금 검수·입장 체크·공연 상태 | `ops-state` |
| `S5Recruit` · `P6Guestbook` · `S13Settlement` · `S25ClubOps` · `S32Admin` | 모집 글·방명록·정산·로그아웃·신고 | `dead-ends` |
| `S14Me` · `L2Clubs` | 마이·동아리 목록 배선 | `wiring-audit` |
| `S10ShowNew` | 공연 만들 때 안 묻는 값(셋리스트 등) | `show-edit` · `social-fill` |
| `C1Connections` · `S4Club` 교류 · `ConnectionGraph` · `Cable` · `S6Proposal` | **마음온도·지식그래프를 그리기만 하고 맺는 길이 없음** | `exchange` |
| `S29BankAccount` · `pay/bankAccount.ts` | 예약 계좌 | `bank-account` |
| `S34ClubProfile` | 동아리 프로필 채우기 | `social-fill` |

## 아직 남은 것 (이번에 안 고침)

- **`S9Chat` 대화** — 전부 적어 둔 값입니다. 동아리 사이 대화 서버가 없고,
  2025년 앱의 `chatApi` 는 돈 낸 관객만 쓸 수 있어 쓸 수 없습니다. 「대화」 로
  들어가는 길이 다섯 군데에 있는데 전부 가짜 대화로 갑니다. 서버부터 있어야
  합니다.
- **`S8Notifications` 알림** — 알림 서버가 없습니다. 지금은 적어 둔 알림만
  보입니다. 위의 공지·지원 수락 모두 「알림이 간다」 고 적지 않은 까닭입니다.
- **`S19Run` 라인업** — 합동 공연의 참여 팀을 적는 자리가 서버에 없습니다
  (`clubEvents` 에 라인업 칸이 없습니다). 그래서 타임라인은 적어 둔 6팀으로
  계산하는 계산기입니다. 공지만 진짜로 남게 했습니다. 라인업 모델은
  `clubEventsApi.js` 를 들고 있는 `ops-state` 와 겹칩니다.
- **명함 화면 둘이 페르소나 모델에 없습니다** — `scripts/simulate-personas.mjs`
  의 전제 다섯이 코드와 어긋나 종료 코드 1 이던 것은 고쳤고(전제 32개 전부
  일치, `--env prod` 로 끝까지 못 간 사람 0명), `/ui/card` 와 `/ui/card/:code`
  는 여정에 아직 넣지 않았습니다. 공연 당일 현장에서 갈라지는 길이라 차원을
  하나 더 들여야 합니다. 되돌아가도 경고가 뜨지 않습니다.
- **「입금 확인 중」 에서 더 안 가는 것** (`--env prod` 에서 46.8%) — 확인이
  운영진 기기 저장소에 남아 예매자 기기에서 안 열립니다. `pay/ticketState.ts`
  는 `ops-state` 것이라 손대지 않았습니다.

## 새로 생긴 서버

| 주소 | 파일 | 액션 |
| --- | --- | --- |
| `/api/venue-days` | `server/lib/venueDaysApi.js` | 공개: `list` / 공연장: `mine` `upsert` `set-open` `delete` `applications` `respond` / 동아리: `apply` `withdraw` `my-applications` |
| `/api/show-notices` | `server/lib/showNoticesApi.js` | 공개: `list` / 주최 운영진: `add` `remove` |

`supabase/migrations/20261212140000_venue_open_days.sql` 에 세 모음
(`venueOpenDays` · `venueDayApplications` · `showNotices`)을 넣었고,
`server/lib/supabaseDb.js` 의 `TABLES` 에도 올렸습니다. 두 파일 모두
`where` 를 `==` 밖으로 쓰지 않습니다 — 슈퍼베이스 어댑터가 던집니다.

시험은 `scripts/venue-days/test.mjs` 에 28개 있습니다
(`node --import ./scripts/venue-days/register.mjs scripts/venue-days/test.mjs`).
공연장이 날 올리고 → 동아리가 지원하고 → 공연장이 수락하면 그 공연 문서에
공연장 이름이 적히는 것까지, 브라우저에서도 직접 눌러 확인했습니다.
