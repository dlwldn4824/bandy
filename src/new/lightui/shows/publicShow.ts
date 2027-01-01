import type { RunPlan } from './runPlan.ts'
import { useEffect, useState } from 'react'
import { getEventShared } from './eventGet.ts'
import { useCameBack } from '../cameBack.ts'
import { putBankAccount, type BankAccount } from '../pay/bankAccount.ts'
import type { MyShow } from './myShows.ts'
import { shopFrom, encoreFrom, type ShopItem, type Encore } from './extras.ts'

/**
 * 공연 하나를 누구나 읽습니다.
 *
 * 상세 화면은 「내가 만든 공연」 에서만 찾고 있었습니다. 내가 만든 공연은
 * 내 기기에만 있었으니, 예매 링크를 받은 관객 화면에서는 늘 「그 공연을
 * 찾을 수 없어요」 였습니다.
 */
export type ShowLoad =
  | { state: 'loading' }
  | { state: 'found'; show: MyShow; sale: ShowSale; bank: BankAccount | null }
  | { state: 'missing' }

interface ServerEvent {
  id: string
  clubId?: string
  clubName?: string
  coHosts?: { clubId: string; clubName: string }[]
  title?: string
  startsAt?: number
  venueName?: string
  poster?: string
  description?: string
  venueAddress?: string
  venueLat?: number | null
  venueLng?: number | null
  venuePlaceId?: string
  venuePlaceName?: string
  doorsAt?: string
  setlist?: string
  price?: number
  capacity?: number
  seatsLeft?: number | null
  stage?: string
  runPlan?: RunPlan | null
  shop?: unknown
  encore?: unknown
}

/**
 * 공연과 같이 내려오는 주최 동아리.
 *
 * 계좌가 여기 붙어 있습니다. **예매자는 그 동아리 부원이 아니라** 동아리
 * 쪽 길(`profile`)을 부를 수 없습니다. 그래서 돈을 보낼 곳을 알 길이
 * 공연 응답뿐이고, 전에는 그게 없어서 입금 안내가 늘 빈 칸이었습니다.
 */
interface ServerClub {
  id?: string
  name?: string
  bank?: BankAccount | null
}

/**
 * 예매 화면이 쓰는 값 — 공연마다 다릅니다.
 *
 * 전에는 예매 화면이 목에서 가격을 읽었습니다. 공연이 뭐든 15,000원에
 * 수수료가 붙었고, 무료 공연도 그렇게 떴습니다. 돈을 받는 화면에
 * 적힌 숫자가 공연과 다르면 그건 그냥 틀린 것입니다.
 */
export interface ShowSale {
  price: number
  capacity: number
  seatsLeft: number | null
  stage: string
  /** 공연 소개 */
  description: string
  /**
   * 셋리스트 — 한 줄에 한 곡.
   *
   * 전에는 소개와 한 칸이었습니다. 따로 적은 것이 없는 옛 공연은 소개 칸을
   * 그대로 돌려줍니다 — 거기 적어 둔 셋리스트가 사라지면 안 됩니다.
   */
  setlist: string
  venueAddress: string
  /** 공연장 좌표. 서버가 모르면 `null` 이고, 그러면 지도를 안 그립니다 */
  venueLat: number | null
  venueLng: number | null
  /** 이름과 주소가 함께 맞은 카카오 장소 번호. 없으면 빈 값 */
  venuePlaceId: string
  /** 그 장소의 등록된 이름. 줄여 적은 공연장 이름 대신 지도 검색에 씁니다 */
  venuePlaceName: string
  doorsAt: string
  /** 공연 당일 타임라인의 재료. 운영진이 아직 안 짰으면 `null` */
  runPlan: RunPlan | null
  /** 함께 여는 동아리 (연합 공연). 없으면 빈 배열 */
  coHosts: { clubId: string; clubName: string }[]
  /** 동아리가 이 공연에 등록한 굿즈 · 음료. 없으면 빈 배열 */
  shop: ShopItem[]
  /** 앵콜 곡 투표 — 열려 있는지와 후보 곡 */
  encore: Encore
}

function toLocalInput(ms: number): string {
  if (!ms) return ''
  const d = new Date(ms)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`
}

export function usePublicShow(showId: string): ShowLoad {
  const [load, setLoad] = useState<ShowLoad>({ state: 'loading' })
  const back = useCameBack()

  useEffect(() => {
    if (!showId) {
      setLoad({ state: 'missing' })
      return
    }
    let alive = true
    const run = async () => {
      try {
        const data = await getEventShared<{ event?: ServerEvent; club?: ServerClub }>(showId)
        if (!alive) return
        // 받아 둡니다 — 같은 동아리의 다른 화면도 다시 묻지 않게
        if (data.event?.clubId) putBankAccount(data.event.clubId, data.club?.bank ?? null)
        setLoad(
          data.event
            ? {
                state: 'found',
                show: {
                  id: data.event.id,
                  clubId: data.event.clubId || '',
                  clubName: data.event.clubName || '',
                  title: data.event.title || '',
                  at: toLocalInput(data.event.startsAt || 0),
                  venue: data.event.venueName || '',
                  poster: data.event.poster || undefined,
                },
                sale: {
                  price: Number(data.event.price ?? 0),
                  capacity: Number(data.event.capacity ?? 0),
                  seatsLeft:
                    data.event.seatsLeft === null || data.event.seatsLeft === undefined
                      ? null
                      : Number(data.event.seatsLeft),
                  stage: String(data.event.stage ?? ''),
                  description: data.event.description || '',
                  setlist: data.event.setlist || data.event.description || '',
                  venueAddress: data.event.venueAddress || '',
                  venueLat: typeof data.event.venueLat === 'number' ? data.event.venueLat : null,
                  venueLng: typeof data.event.venueLng === 'number' ? data.event.venueLng : null,
                  venuePlaceId: data.event.venuePlaceId || '',
                  venuePlaceName: data.event.venuePlaceName || '',
                  doorsAt: data.event.doorsAt || '',
                  runPlan: data.event.runPlan ?? null,
                  coHosts: Array.isArray(data.event.coHosts) ? data.event.coHosts : [],
                  shop: shopFrom(data.event.shop),
                  encore: encoreFrom(data.event.encore),
                },
                /** 돈을 보낼 곳 — 없으면 `null`. 지어내지 않습니다 */
                bank: data.club?.bank ?? null,
              }
            : { state: 'missing' },
        )
      } catch {
        // 돌아와서 다시 받다 끊긴 것이면 보여 주던 공연을 그대로 둡니다
        if (alive) {
          setLoad((cur) =>
            cur.state === 'found' && cur.show.id === showId ? cur : { state: 'missing' },
          )
        }
      }
    }
    void run()
    return () => {
      alive = false
    }
  }, [showId, back])

  return load
}
