import { callEvents, SHOWS_CHANGED } from '../auth/bandyApi.ts'
import { onCameBack } from '../cameBack.ts'

/*
  공연 하나(`club-events get`)를 화면들이 같이 씁니다.

  예매 한 번에 같은 공연을 다섯 번쯤 받고 있었습니다 — 공연 상세가 두 번
  (내용 · 단계), 예매 화면이 한 번, 입금 화면이 두 번. 한 번 받을 때마다
  서버는 남은 좌석 칸 여덟 개와 동아리 문서를 읽습니다. 받은 것은 10초 동안
  같이 쓰고, 받는 중이면 그 요청을 같이 기다립니다. 공연을 고치거나 예매 ·
  취소하면 비웁니다(남은 좌석이 바뀌니까).
*/
const TTL = 10 * 1000
const cache = new Map<string, { at: number; data: unknown }>()
const inFlight = new Map<string, Promise<unknown>>()

if (typeof window !== 'undefined') {
  window.addEventListener(SHOWS_CHANGED, () => cache.clear())
}
onCameBack(() => cache.clear())

export function getEventShared<T>(eventId: string): Promise<T> {
  const hit = cache.get(eventId)
  if (hit && Date.now() - hit.at < TTL) return Promise.resolve(hit.data as T)
  const going = inFlight.get(eventId)
  if (going) return going as Promise<T>
  const p = callEvents<Record<string, unknown>>('get', { eventId })
    .then((data) => {
      cache.set(eventId, { at: Date.now(), data })
      return data
    })
    .finally(() => inFlight.delete(eventId))
  inFlight.set(eventId, p)
  return p as Promise<T>
}
