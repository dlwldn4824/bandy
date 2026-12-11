/**
 * 데모 스위치 — 적어 둔 공연·부원·입금을 보여 줄지.
 *
 * 켜고 끄는 자리가 한 군데여야 합니다. 화면마다 「데모일 때」 가 흩어져
 * 있으면, 배포된 곳에서 어느 화면이 아직 가짜를 들고 있는지 알 수
 * 없습니다.
 *
 *   로컬(`npm run dev`)      → 켜짐. UX 를 보려면 화면이 차 있어야 합니다.
 *   배포된 곳                → 꺼짐. 처음 들어온 동아리가 남의 공연 42건과
 *                              남의 QR 을 자기 것으로 봅니다.
 *   배포된 곳 + `?demo=1`    → 켜짐. 폰으로 보여 줄 때 씁니다. 켜져 있는
 *                              동안에는 화면 맨 위에 그렇다고 적힙니다.
 *
 * `?demo=0` 으로 끕니다. 창을 닫으면 어차피 꺼집니다(sessionStorage).
 */

const KEY = 'bandy.lightui.demo'

function readFlag(): boolean {
  try {
    const asked = new URLSearchParams(window.location.search).get('demo')
    if (asked === '1') sessionStorage.setItem(KEY, '1')
    if (asked === '0') sessionStorage.removeItem(KEY)
    return sessionStorage.getItem(KEY) === '1'
  } catch {
    // 사파리 비공개 창에서는 sessionStorage 가 막힙니다. 그때는 그냥 꺼 둡니다.
    return false
  }
}

/** 로컬이면 늘 켜짐, 배포된 곳에서는 `?demo=1` 일 때만 */
export const DEMO: boolean = import.meta.env.DEV || readFlag()

/** 배포된 곳에서 켜진 상태 — 화면 위에 그렇다고 적어야 하는 경우 */
export const DEMO_IS_LOUD: boolean = DEMO && !import.meta.env.DEV
