import { useEffect, useSyncExternalStore } from 'react'
import { getBank } from '../pay/deposit.ts'
import { callEvents, JoinApiError, NoServerError } from '../auth/bandyApi.ts'
import { getEventShared } from './eventGet.ts'
import { onCameBack, useCameBack } from '../cameBack.ts'
import { getMembership, useMembership } from '../auth/membership.ts'

/**
 * 공연이 지금 어디쯤인지.
 *
 * 공연을 만들면 곧바로 끝이었습니다. 「올렸다」 와 「판다」 와 「닫았다」 가
 * 구분되지 않아서, 아직 팀도 안 모인 공연이 예매를 받고 있었고 마감한
 * 공연을 다시 열 길이 없었습니다.
 *
 *   초안 → 팀 모으는 중 → 예매 중 ⇄ 마감 → 당일 → 정산
 *
 * **누가 정하느냐가 둘로 갈립니다.** 초안·팀 모으는 중·예매 중·마감은
 * 운영진이 누르고, 당일과 정산은 공연 날짜에서 나옵니다. 시계가 정하는
 * 것을 버튼으로 두면 눌러도 아무 일 없는 버튼이 또 생깁니다.
 *
 * 그리고 **예매 중 ⇄ 마감은 되돌릴 수 있어야 합니다.** 자리가 남았는데
 * 실수로 닫았다고 공연을 다시 만들 수는 없습니다.
 *
 * 참은 **서버**입니다 — 공연 문서의 `stage` 칸(`club-set-stage`). 기기에
 * 적어 두는 것은 화면을 빨리 그리기 위한 사본입니다. 한동안 사본만
 * 있었습니다. 그래서 운영진이 「예매 열기」 를 눌러도 서버는 모르고,
 * 폰을 바꾸면 팔던 공연이 다시 초안으로 보였습니다.
 *
 * 다만 **시계가 서버보다 먼저입니다** — 날이 지난 공연은 서버에 무엇이
 * 적혀 있어도 정산입니다 (`resolve`).
 */

export type Stage = 'draft' | 'gathering' | 'selling' | 'closed' | 'today' | 'settling'

/** 운영진이 직접 고를 수 있는 단계 */
export type SetStage = 'draft' | 'gathering' | 'selling' | 'closed'

export const STAGES: { key: Stage; label: string; what: string }[] = [
  { key: 'draft', label: '초안', what: '우리 동아리에만 보입니다. 둘러보기에는 표시되지 않습니다.' },
  { key: 'gathering', label: '팀 모으는 중', what: '공연만 보입니다. 예매는 아직 받지 않습니다.' },
  { key: 'selling', label: '예매 중', what: '누구나 예매할 수 있습니다.' },
  { key: 'closed', label: '마감', what: '예매가 마감됐습니다. 다시 열 수 있습니다.' },
  { key: 'today', label: '당일', what: '공연 당일입니다. 입구에서 QR을 스캔합니다.' },
  /* 이름이 「정산」 이어서 끝난 공연이 전부 할 일이 남은 것처럼 보였습니다. 티켓 값은 동아리
     계좌로 바로 들어와서 따로 넘길 단계가 없습니다 — 남은 일이 있는지는 정산 화면이 말합니다 */
  { key: 'settling', label: '끝남', what: '공연이 끝났습니다. 받은 금액은 정산에서 볼 수 있습니다.' },
]

export const STAGE = Object.fromEntries(STAGES.map((s) => [s.key, s])) as Record<
  Stage,
  (typeof STAGES)[number]
>

const KEY = 'bandy.lightui.showStage'
const listeners = new Set<() => void>()

/** 운영진이 고를 수 있는 네 단계 — 서버의 EVENT_STAGES 와 같습니다 */
const SET_STAGES: SetStage[] = ['draft', 'gathering', 'selling', 'closed']

/** 이번 세션에 서버에 물어본 공연 — 같은 것을 두 번 묻지 않게 */
const loaded = new Set<string>()
// 돌아오면 다시 묻습니다 — 그사이 운영진이 마감했을 수 있습니다
onCameBack(() => loaded.clear())

function read(): Record<string, SetStage> {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) return JSON.parse(raw) as Record<string, SetStage>
  } catch {
    /* 사생활 보호 모드 등 */
  }
  return {}
}

let current = read()
let snapshot = current

function publish() {
  snapshot = current
  try {
    localStorage.setItem(KEY, JSON.stringify(current))
  } catch {
    /* 저장이 막혀도 이번 세션 동안은 동작합니다 */
  }
  listeners.forEach((fn) => fn())
}

function subscribe(fn: () => void) {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}

const get = () => snapshot

/** `2026-11-22T19:00` — UTC 로 새기면 하루가 밀립니다 */
function parseAt(at: string): Date {
  const [date, time = '00:00'] = at.split('T')
  const [y, m, d] = date.split('-').map(Number)
  const [hh, mm] = time.split(':').map(Number)
  return new Date(y, m - 1, d, hh, mm)
}

function sameDay(a: Date, b: Date) {
  return (
    a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()
  )
}

/**
 * 시계가 먼저입니다. 공연 날이 지났으면 무엇을 눌러 뒀든 정산이고,
 * 오늘이면 당일입니다 — 날짜는 운영진이 고를 수 있는 것이 아닙니다.
 */
export function resolve(at: string | undefined, set: SetStage | undefined): Stage {
  const chosen: SetStage = set ?? 'selling'
  if (!at) return chosen
  const when = parseAt(at)
  const now = new Date()
  if (sameDay(when, now)) return 'today'
  if (when.getTime() < now.getTime()) return 'settling'
  return chosen
}

/**
 * 예매를 열기 전에 갖춰야 하는 것.
 *
 * **무료 공연에는 계좌를 묻지 않습니다.** 받을 돈이 없으니 보낼 곳도
 * 없습니다. 그런데 값에 상관없이 계좌를 받고 있어서, 무료로 여는
 * 동아리가 「하나라도 비어 있으면 예매를 열 수 없습니다」 앞에서
 * 막혔습니다. 쓰지도 않을 계좌번호를 적어야 다음으로 넘어갔습니다.
 *
 * 값을 모를 때(`price` 가 안 넘어왔을 때)는 묻습니다 — 돈을 받는데
 * 계좌가 없는 쪽이 더 나쁩니다.
 *
 * 계좌는 **그 공연을 연 동아리** 것을 봅니다(`show.clubId`). 서버에 적힌
 * 값이고, 화면이 열릴 때 `useBankAccount` 가 받아 둡니다 — 전에는 기기에
 * 적힌 값을 봐서, 폰을 바꾸면 등록해 둔 계좌가 「없음」 으로 보였습니다.
 */
export function openChecklist(show: {
  at?: string
  venue?: string
  price?: number
  clubId?: string
  poster?: string
  /** 값이 있는 굿즈 · 음료를 파는가 — 무료 공연이어도 그 값은 계좌로 받습니다 */
  shopPaid?: boolean
}): { k: string; ok: boolean; how: string; soft?: boolean }[] {
  const free = show.price === 0
  const needsBank = !free || show.shopPaid === true
  return [
    { k: '공연 날짜', ok: Boolean(show.at), how: '공연 정보에서 날짜를 입력해 주세요.' },
    { k: '공연장', ok: show.venue !== undefined ? Boolean(show.venue) : true, how: '공연장을 먼저 입력해 주세요.' },
    {
      k: '입금 계좌',
      // 모듈 상수로 읽으면 방금 등록하고 돌아와도 false 입니다
      ok: !needsBank || getBank(show.clubId).ready,
      // 계좌 없이 표를 팔면 돈 낼 길이 없는 공연을 파는 것입니다
      how: !needsBank
        ? '무료 공연이라 계좌가 없어도 됩니다.'
        : '동아리 계좌가 있어야 예매자가 입금할 수 있습니다.',
    },
    /*
      가격을 안 적으면 무료 선착순으로 열립니다 — 예매가 들어오는 즉시 확정이라
      돈을 받으려던 공연이면 되돌리기 어렵습니다. 막지는 않고(soft) 짚어 둡니다.
    */
    {
      k: '티켓 가격',
      ok: !free,
      how: '가격이 비어 있어 무료로 열립니다. 유료로 판매하려면 가격을 입력해 주세요.',
      soft: true,
    },
    /*
      권장 — 없어도 예매는 열립니다(soft). 공연명 · 일시만으로 먼저 만들고
      여기서 채우는 흐름이라, 포스터도 빠진 것으로 짚어 둡니다.
    */
    {
      k: '포스터',
      ok: Boolean(show.poster),
      how: '없어도 열 수 있지만, 포스터가 있으면 둘러보기에서 눈에 띕니다.',
      soft: true,
    },
  ]
}

/** 훅 밖에서 단계를 적습니다 — 공연을 만들 때 초안으로 두는 자리 */
export function setStage(showId: string, next: SetStage) {
  current = { ...current, [showId]: next }
  publish()
}

/**
 * 서버에서 받은 단계를 사본에 적습니다.
 *
 * 공연 목록을 한 번 받으면 거기에 단계가 다 들어 있습니다 — 공연마다
 * 또 물어볼 일이 없게, 받아 온 쪽이 여기에 부어 줍니다.
 */
export function cacheStages(rows: { id: string; stage?: string }[]) {
  let changed = false
  const next = { ...current }
  for (const row of rows) {
    const stage = row.stage as SetStage
    if (!SET_STAGES.includes(stage)) continue
    if (next[row.id] === stage) continue
    next[row.id] = stage
    loaded.add(row.id)
    changed = true
  }
  if (!changed) return
  current = next
  publish()
}

/**
 * 공연 하나의 단계를 서버에서 받습니다.
 *
 * 관객 화면도 이걸 씁니다. 전에는 운영진 폰에만 있어서, 「마감」 을
 * 눌러도 다른 사람 화면에서는 계속 예매 중이었습니다.
 */
export async function loadStage(showId: string): Promise<void> {
  if (!showId || loaded.has(showId)) return
  loaded.add(showId)
  try {
    const data = await getEventShared<{ event?: { id: string; stage?: string } }>(showId)
    if (data.event) cacheStages([data.event])
  } catch (e) {
    // 못 받았으면 사본으로 돕니다. 다음에 다시 물어볼 수 있게 표를 떼어 둡니다.
    if (e instanceof NoServerError) loaded.delete(showId)
  }
}

/** 우리 동아리 공연 단계를 한 번에 — 공연 관리 목록이 씁니다 */
export async function loadClubStages(clubId: string): Promise<void> {
  if (!clubId || loaded.has(`club:${clubId}`)) return
  loaded.add(`club:${clubId}`)
  try {
    const data = await callEvents<{ events?: { id: string; stage?: string }[] }>('list', {
      clubId,
      includePast: true,
    })
    cacheStages(data.events ?? [])
  } catch (e) {
    if (e instanceof NoServerError) loaded.delete(`club:${clubId}`)
  }
}

/**
 * 단계를 옮깁니다 — 서버에 적히면 참입니다.
 *
 * 올라가지 못했으면 **사본도 되돌립니다.** 화면에만 「예매 중」 이라고
 * 적어 두면 운영진은 열었다고 알고 관객은 못 삽니다. 눌러도 아무 일
 * 없는 버튼보다, 왜 안 됐는지 말하는 버튼이 낫습니다.
 */
export async function pushStage(
  showId: string,
  next: SetStage,
): Promise<{ ok: true } | { ok: false; why: string }> {
  const before = current[showId]
  const clubId = getMembership()?.clubId ?? ''
  if (!clubId) return { ok: false, why: '동아리 운영진만 상태를 변경할 수 있습니다.' }

  // 먼저 그려 둡니다 — 누른 즉시 바뀌어야 두 번 누르지 않습니다
  setStage(showId, next)
  try {
    await callEvents('club-set-stage', { clubId, eventId: showId, stage: next })
    loaded.add(showId)
    return { ok: true }
  } catch (e) {
    if (before === undefined) {
      const rest = { ...current }
      delete rest[showId]
      current = rest
      publish()
    } else {
      setStage(showId, before)
    }
    return { ok: false, why: stageFailMessage(e) }
  }
}

/** 못 올린 까닭을 사람 말로 — 무엇을 하면 풀리는지까지 */
export function stageFailMessage(error: unknown): string {
  if (error instanceof NoServerError) {
    return '서버에 연결되지 않아 변경하지 못했습니다. 연결되면 다시 눌러 주세요. 그때까지는 예매자에게도 전과 똑같이 보입니다.'
  }
  const code = error instanceof JoinApiError ? error.code : ''
  if (code === 'not_a_manager') return '운영진만 상태를 변경할 수 있습니다.'
  if (code === 'club_not_found') {
    return '서버에서 우리 동아리를 찾지 못했습니다. 로그아웃했다가 다시 로그인해 주세요.'
  }
  if (code === 'forbidden') return '우리 동아리 공연이 아닙니다.'
  if (code === 'event_not_found') {
    return '서버에 이 공연이 없습니다. 운영 탭에서 다시 올려 주세요.'
  }
  return '상태를 변경하지 못했습니다. 잠시 뒤 다시 눌러 주세요.'
}

export function useStage(showId: string, at?: string) {
  const all = useSyncExternalStore(subscribe, get, get)
  const set = all[showId]
  const stage = resolve(at, set)
  const back = useCameBack()

  // 들어올 때 서버에 한 번 물어봅니다 — 사본이 옛것일 수 있습니다
  useEffect(() => {
    void loadStage(showId)
  }, [showId, back])

  return {
    stage,
    /**
     * 지금 예매 · 추가 구매를 받는가. 공연 당일에도 운영진이 마감하지 않았으면
     * 받습니다 — 서버는 날짜로 막지 않는데 화면만 자정에 닫혀서, 당일에 오는
     * 사람이 예매하지 못했습니다.
     */
    open: (stage === 'selling' || stage === 'today') && (set ?? 'selling') === 'selling',
    /** 날짜가 정한 단계는 운영진이 못 바꿉니다 */
    locked: stage === 'today' || stage === 'settling',
    /** 서버에 적습니다. 못 적었으면 까닭을 돌려줍니다 */
    move: (next: SetStage) => pushStage(showId, next),
  }
}

/** 목록에서 여러 공연의 단계를 한꺼번에 읽을 때 */
export function useStages() {
  const all = useSyncExternalStore(subscribe, get, get)
  const { membership } = useMembership()
  const clubId = membership?.clubId ?? ''
  const back = useCameBack()

  // 목록 화면은 공연마다 묻지 않고 한 번에 받습니다
  useEffect(() => {
    void loadClubStages(clubId)
  }, [clubId, back])

  return (show: { id: string; at?: string }) => resolve(show.at, all[show.id])
}
