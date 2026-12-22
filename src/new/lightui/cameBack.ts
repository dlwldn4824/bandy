import { useSyncExternalStore } from 'react'

/*
  다른 앱 · 다른 탭에 갔다 돌아온 순간.

  공연 목록 · 공연 상세 · 예매 명단은 한 번 받으면 얼마 동안 같이 씁니다.
  그사이 남이 고친 것(새 예매, 마감, 남은 좌석)은 그 시간이 지나야 보였고,
  돌아와도 그대로였습니다. 돌아오면 붙잡아 둔 값을 버리고, 보고 있던
  화면이 조용히 다시 받습니다.
*/
const GAP_MS = 5000
let count = 0
let at = Date.now()
const clearers: (() => void)[] = []
const listeners = new Set<() => void>()

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || Date.now() - at < GAP_MS) return
    at = Date.now()
    count += 1
    // 붙잡아 둔 값을 먼저 버려야 화면이 새로 받습니다
    clearers.forEach((fn) => fn())
    listeners.forEach((fn) => fn())
  })
}

/** 돌아왔을 때 붙잡아 둔 값을 버립니다 — 파일을 읽을 때 한 번 겁니다 */
export function onCameBack(fn: () => void) {
  clearers.push(fn)
}

function subscribe(fn: () => void) {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}
const get = () => count

/** 돌아올 때마다 오르는 수 — 받아 오는 효과의 deps 에 넣습니다 */
export function useCameBack(): number {
  return useSyncExternalStore(subscribe, get, get)
}
