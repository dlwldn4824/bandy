/**
 * 새 버전이 올라왔는지 보고, 화면을 옮기는 틈에 새로 받습니다.
 *
 * 홈 화면에 추가한 앱은 한 번 띄우면 휴대폰이 메모리에 그대로 들고 있습니다.
 * 다시 열어도 처음부터 읽지 않아서, 고친 것을 올려도 앱을 완전히 껐다 켜기
 * 전까지는 옛 화면이 돕니다. 브라우저 탭을 오래 열어 둔 사람도 같습니다.
 *
 * 앱으로 돌아올 때 서버의 첫 페이지를 한 번 받아 번들 이름을 견줍니다.
 * 다르면 표시만 해 두고, 탭이 있는 화면으로 옮겨 갈 때 새로 읽습니다.
 * 그 자리에서 바로 읽으면 적고 있던 것이 날아갑니다. 탭 화면은 적는 도중인
 * 것이 없는 자리입니다.
 */

const BUNDLE = /index-[A-Za-z0-9_-]+\.js/
/** 묻는 간격 — 앱을 들락거릴 때마다 묻지 않습니다 */
const GAP_MS = 5 * 60 * 1000
/** 같은 버전으로 두 번 새로 읽지 않게 적어 둡니다 */
const DONE_KEY = 'bandy.lightui.reloadedFor'

let stale = ''
let askedAt = 0
let watching = false

function running() {
  for (const script of Array.from(document.scripts)) {
    const hit = script.src.match(BUNDLE)
    if (hit) return hit[0]
  }
  return ''
}

async function ask() {
  if (stale) return
  const now = Date.now()
  if (now - askedAt < GAP_MS) return
  askedAt = now
  const mine = running()
  // 개발 서버에는 번들 이름이 없습니다 — 견줄 것이 없으니 묻지 않습니다
  if (!mine) return
  try {
    const res = await fetch('/ui', { cache: 'no-store' })
    if (!res.ok) return
    const served = (await res.text()).match(BUNDLE)?.[0] ?? ''
    if (served && served !== mine) stale = served
  } catch {
    /* 못 물어봤으면 다음에 다시 묻습니다 */
  }
}

/** 앱으로 돌아올 때마다 묻게 걸어 둡니다. 여러 번 불러도 한 번만 겁니다 */
export function watchVersion() {
  if (watching) return
  watching = true
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void ask()
  })
}

/**
 * 새 버전이 있으면 지금 새로 읽습니다. 탭이 있는 화면이 뜰 때 부릅니다.
 * 새 버전이 없으면 다음을 위해 한 번 물어 둡니다.
 */
export function reloadIfStale() {
  if (!stale) {
    void ask()
    return
  }
  const target = stale
  stale = ''
  try {
    // 새로 읽었는데도 옛 번들이 오면(캐시) 화면을 옮길 때마다 다시 읽게 됩니다
    if (sessionStorage.getItem(DONE_KEY) === target) return
    sessionStorage.setItem(DONE_KEY, target)
  } catch {
    /* 적어 둘 수 없으면 되풀이를 막을 수 없으니 새로 읽지 않습니다 */
    return
  }
  window.location.reload()
}
