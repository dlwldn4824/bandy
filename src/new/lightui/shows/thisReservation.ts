import { useEffect, useState } from 'react'
import { callEvents } from '../auth/bandyApi.ts'
import { getSession } from '../auth/kakao.ts'
import { usePublicShow } from './publicShow.ts'

/**
 * 입금 화면이 보여 줄 값 — **방금 잡은 자리 하나**.
 *
 * 전에는 입금 화면이 목을 읽었습니다. 34,000원, 입금자명 이지우,
 * 「멜로딕 단독 공연」. 노을 공연을 예매한 사람이 남의 이름과 남의 공연을
 * 보고 돈을 보내게 됩니다. 입금 화면에 적힌 숫자가 틀리면 그 돈이 어디로
 * 갔는지 아무도 모릅니다.
 */

/** 서버가 내주는 예매 한 줄 */
export interface Booked {
  id: string
  eventId: string
  eventTitle?: string
  clubName?: string
  name: string
  headcount: number
  /** 함께 산 굿즈 · 음료와 그 합계 (서버 serializeReservation) */
  addons?: { name: string; qty: number }[]
  addonTotal?: number
  payState?: string
  startsAt?: number
}

export interface DepositView {
  amountValue: number
  amount: string
  depositorName: string
  bookingNo: string
  title: string
  detail: { k: string; v: string }[]
  /** 예매를 아직 못 찾았습니다 — 숫자를 지어내지 않고 기다립니다 */
  pending: boolean
}

const DAY = ['일', '월', '화', '수', '목', '금', '토']

/**
 * 예매번호를 만듭니다.
 *
 * 예매 id 는 `공연id__전화번호` 입니다. 그 끝을 자르면 **전화번호 꼬리가
 * 그대로 예매번호로** 나옵니다. 번호가 010-0000-0000 이면 예매번호가
 * `00000000` 이고, 화면을 남에게 보여 주면 번호를 보여 주는 셈입니다.
 *
 * id 전체를 섞어 짧은 글자로 만듭니다. 같은 예매는 늘 같은 번호가 되고,
 * 거꾸로 전화번호를 알아낼 수는 없습니다.
 */
function shortCode(id: string): string {
  let h = 0
  for (let i = 0; i < id.length; i += 1) {
    h = (h * 31 + id.charCodeAt(i)) | 0
  }
  return Math.abs(h).toString(36).toUpperCase().padStart(6, '0').slice(0, 6)
}

function whenText(startsAt?: number): string {
  if (!startsAt) return ''
  const d = new Date(startsAt)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${p(d.getMonth() + 1)}.${p(d.getDate())} (${DAY[d.getDay()]}) ${p(d.getHours())}:${p(d.getMinutes())}`
}

/**
 * 넘겨받은 예매를 쓰고, 없으면 서버에서 다시 찾습니다.
 *
 * 새로고침하면 넘겨받은 것이 사라집니다. 그때 목으로 떨어지면 남의 금액이
 * 뜨니, 로그인해 둔 이름·번호로 다시 찾습니다. 그것도 없으면 못 찾았다고
 * 말합니다.
 */
export function useThisReservation(showId: string, passed?: Booked): DepositView {
  const [found, setFound] = useState<Booked | undefined>(passed)
  const load = usePublicShow(showId)
  const session = getSession()

  useEffect(() => {
    if (passed) {
      setFound(passed)
      return
    }
    const name = session?.nickname ?? ''
    const phone = session?.phone ?? ''
    if (!showId || !name.trim() || phone.replace(/\D/g, '').length < 9) return
    let alive = true
    const run = async () => {
      try {
        const out = await callEvents<{ reservations?: Booked[] }>('my-reservations', {
          name,
          phone,
        })
        const mine = (out.reservations ?? []).find((r) => r.eventId === showId)
        if (alive && mine) setFound(mine)
      } catch {
        // 못 찾으면 못 찾았다고 합니다 — 목으로 떨어지지 않습니다
      }
    }
    void run()
    return () => {
      alive = false
    }
  }, [showId, passed, session?.nickname, session?.phone])

  if (!found) {
    return {
      amountValue: 0,
      amount: '—',
      depositorName: '',
      bookingNo: '',
      title: load.state === 'found' ? load.show.title : '',
      detail: [],
      pending: true,
    }
  }

  const unit = load.state === 'found' ? load.sale.price : 0
  // 티켓값 × 매수 + 굿즈 · 음료. 티켓의 입금할 곳 · 입금 관리 · 자동 확인과
  // 같은 금액이어야 보낸 돈이 「금액이 다름」 으로 빠지지 않습니다 (서버 amountOf)
  const amountValue = found.headcount * unit + (found.addonTotal ?? 0)
  const title = found.eventTitle || (load.state === 'found' ? load.show.title : '')

  return {
    amountValue,
    amount: `${amountValue.toLocaleString('ko-KR')}원`,
    depositorName: found.name,
    bookingNo: `예매번호 B-${shortCode(found.id)}`,
    title,
    detail: [
      { k: '공연', v: title },
      { k: '일시', v: whenText(found.startsAt) },
      { k: '티켓', v: `${found.headcount}매` },
      {
        k: '굿즈 · 음료',
        v: (found.addons ?? []).map((a) => (a.qty > 1 ? `${a.name} ×${a.qty}` : a.name)).join(', '),
      },
    ].filter((x) => x.v),
    pending: false,
  }
}
