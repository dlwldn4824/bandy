import { useCallback, useEffect, useState } from 'react'
import { getAuthToken, JoinApiError, NoServerError } from '../auth/bandyApi.ts'
import { getMembership } from '../auth/membership.ts'

/**
 * 공연장이 비워 둔 날, 그리고 그 날에 보내는 지원.
 *
 * 밴디의 절반인데 **양쪽이 서로 닿지 않았습니다.** 공연장 쪽(L3)은 날을
 * 올리는 길이 설명 시트뿐이었고 지원 팀 목록은 적어 둔 값이었습니다.
 * 동아리 쪽(S30)은 적어 둔 날 다섯 개를 데모에서만 보여 주고, 「지원하기」 는
 * 기기 안에만 남았습니다. 그래서 공연장이 올려도 동아리가 못 보고, 동아리가
 * 눌러도 공연장에 안 닿았습니다.
 *
 * 이제 `/api/venue-days` 하나를 둘이 같이 봅니다 (server/lib/venueDaysApi.js).
 */

const ENDPOINT = '/api/venue-days'

interface ApiShape {
  ok?: boolean
  error?: string
  [key: string]: unknown
}

/**
 * `/api/venue-days` 를 부릅니다.
 *
 * 모양은 `callJoins`·`callEvents` 와 같고 주소만 다릅니다. 한 함수로
 * 합치지 않는 까닭은 `auth/bandyApi.ts` 머리말에 적혀 있습니다 — 부를 때마다
 * 주소를 적게 하면 빠뜨린 자리가 엉뚱한 곳으로 갑니다.
 */
async function callVenueDays<T extends ApiShape>(
  action: string,
  body: Record<string, unknown> = {},
): Promise<T> {
  const token = getAuthToken()

  let res: Response
  try {
    res = await fetch(ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ action, ...body }),
    })
  } catch {
    throw new NoServerError()
  }

  // API 가 없는 환경에서는 SPA 폴백이 HTML 을 돌려주고 JSON 파싱이 터집니다
  const text = await res.text()
  let data: ApiShape
  try {
    data = JSON.parse(text) as ApiShape
  } catch {
    throw new NoServerError()
  }

  if (!res.ok || !data.ok) {
    const code = String(data.error ?? 'server_error')
    if (code === 'server_not_configured') throw new NoServerError()
    throw new JoinApiError(code, data.detail ?? null)
  }
  return data as T
}

/** 공연장이 올린 날 하나 */
export interface OpenDayRow {
  id: string
  venueId: string
  venue: string
  region: string
  /** `YYYY-MM-DDTHH:mm` — 화면 글자는 여기서 만듭니다 (calendar.ts) */
  at: string
  atMs: number
  cap: number
  /** 공연장이 가져가는 티켓 매출 비율 (%) */
  cut: number
  gear: string
  note: string
  open: boolean
  appliedCount: number
  acceptedCount: number
}

export type ApplicationStatus = 'pending' | 'accepted' | 'rejected'

/** 그 날에 동아리가 보낸 지원 하나 */
export interface ApplicationRow {
  id: string
  dayId: string
  venueId: string
  venue: string
  at: string
  atMs: number
  clubId: string
  clubName: string
  university: string
  showId: string
  showTitle: string
  message: string
  status: ApplicationStatus
  createdAt: number
}

interface ServerDay {
  id?: string
  venueId?: string
  venueName?: string
  region?: string
  at?: number
  cap?: number
  cut?: number
  gear?: string
  note?: string
  open?: boolean
  appliedCount?: number
  acceptedCount?: number
}

interface ServerApplication {
  id?: string
  dayId?: string
  venueId?: string
  venueName?: string
  at?: number
  clubId?: string
  clubName?: string
  university?: string
  showId?: string
  showTitle?: string
  message?: string
  status?: string
  createdAt?: number
}

const pad = (n: number) => String(n).padStart(2, '0')

/**
 * 밀리초를 `YYYY-MM-DDTHH:mm` 으로 — **기기 시간대로** 씁니다.
 *
 * `toISOString()` 은 UTC 라 한국에서는 저녁 공연이 전날로 적힙니다.
 * 날짜 글자를 만드는 쪽(`calendar.ts`)이 문자열을 잘라 쓰기 때문에
 * 여기서 한 번 틀리면 화면 전체가 하루 밀립니다.
 */
export function toAtString(ms: number): string {
  if (!ms) return ''
  const d = new Date(ms)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** `YYYY-MM-DDTHH:mm` → 밀리초 (기기 시간대) */
export function fromAtString(at: string): number {
  const [date = '', time = ''] = at.split('T')
  const [y, m, d] = date.split('-').map(Number)
  const [hh, mm] = time.split(':').map(Number)
  if (!y || !m || !d) return 0
  return new Date(y, m - 1, d, hh || 0, mm || 0).getTime()
}

function toDay(row: ServerDay): OpenDayRow {
  const atMs = Number(row.at || 0)
  return {
    id: String(row.id || ''),
    venueId: String(row.venueId || ''),
    venue: String(row.venueName || ''),
    region: String(row.region || ''),
    at: toAtString(atMs),
    atMs,
    cap: Number(row.cap ?? 0),
    cut: Number(row.cut ?? 0),
    gear: String(row.gear || ''),
    note: String(row.note || ''),
    open: row.open !== false,
    appliedCount: Number(row.appliedCount ?? 0),
    acceptedCount: Number(row.acceptedCount ?? 0),
  }
}

function toApplication(row: ServerApplication): ApplicationRow {
  const atMs = Number(row.at || 0)
  const status = row.status === 'accepted' || row.status === 'rejected' ? row.status : 'pending'
  return {
    id: String(row.id || ''),
    dayId: String(row.dayId || ''),
    venueId: String(row.venueId || ''),
    venue: String(row.venueName || ''),
    at: toAtString(atMs),
    atMs,
    clubId: String(row.clubId || ''),
    clubName: String(row.clubName || ''),
    university: String(row.university || ''),
    showId: String(row.showId || ''),
    showTitle: String(row.showTitle || ''),
    message: String(row.message || ''),
    status,
    createdAt: Number(row.createdAt ?? 0),
  }
}

/** 못 읽었을 때 「날이 없어요」 라고 하면 거짓말이 됩니다 — 구분해 둡니다 */
export type DaysLoad = 'loading' | 'ready' | 'offline' | 'failed'

function loadStateOf(e: unknown): DaysLoad {
  return e instanceof NoServerError ? 'offline' : 'failed'
}

/** 동아리가 보는 목록 — 공개 중이고 아직 지나지 않은 날 */
export function useOpenDays() {
  const [days, setDays] = useState<OpenDayRow[]>([])
  const [state, setState] = useState<DaysLoad>('loading')

  const reload = useCallback(async () => {
    try {
      const data = await callVenueDays<{ days?: ServerDay[] }>('list')
      setDays((data.days || []).map(toDay))
      setState('ready')
    } catch (e) {
      setDays([])
      setState(loadStateOf(e))
    }
  }, [])

  useEffect(() => {
    void reload()
  }, [reload])

  return { days, state, reload }
}

/**
 * 우리가 보낸 지원 — 보내기·거두기도 여기서.
 *
 * 운영진만 보냅니다 (서버도 같은 것을 봅니다 — `not_a_manager`). 소속이
 * 없으면 부를 것도 없어서 빈 채로 둡니다.
 */
export function useDayApplications() {
  const membership = getMembership()
  const clubId = membership?.clubId ?? ''
  const canSend = Boolean(clubId) && membership?.role === 'manager'

  const [mine, setMine] = useState<ApplicationRow[]>([])
  const [state, setState] = useState<DaysLoad>(canSend ? 'loading' : 'ready')
  const [busy, setBusy] = useState<string | null>(null)

  const reload = useCallback(async () => {
    if (!canSend) {
      setMine([])
      setState('ready')
      return
    }
    try {
      const data = await callVenueDays<{ applications?: ServerApplication[] }>('my-applications', {
        clubId,
      })
      setMine((data.applications || []).map(toApplication))
      setState('ready')
    } catch (e) {
      setMine([])
      setState(loadStateOf(e))
    }
  }, [canSend, clubId])

  useEffect(() => {
    void reload()
  }, [reload])

  const apply = useCallback(
    async (dayId: string, show: { id?: string; title: string }) => {
      if (!canSend) return { ok: false as const, reason: 'not_manager' as const }
      setBusy(dayId)
      try {
        await callVenueDays('apply', {
          clubId,
          dayId,
          showId: show.id ?? '',
          showTitle: show.title,
        })
        await reload()
        return { ok: true as const }
      } catch (e) {
        if (e instanceof NoServerError) return { ok: false as const, reason: 'offline' as const }
        const code = e instanceof JoinApiError ? e.code : 'failed'
        return { ok: false as const, reason: code }
      } finally {
        setBusy(null)
      }
    },
    [canSend, clubId, reload],
  )

  const withdraw = useCallback(
    async (dayId: string) => {
      if (!canSend) return { ok: false as const, reason: 'not_manager' as const }
      setBusy(dayId)
      try {
        await callVenueDays('withdraw', { clubId, dayId })
        await reload()
        return { ok: true as const }
      } catch (e) {
        if (e instanceof NoServerError) return { ok: false as const, reason: 'offline' as const }
        const code = e instanceof JoinApiError ? e.code : 'failed'
        return { ok: false as const, reason: code }
      } finally {
        setBusy(null)
      }
    },
    [canSend, clubId, reload],
  )

  return {
    mine,
    state,
    busy,
    canSend,
    /** 이 날에 이미 보냈는가 (거절당한 것은 다시 보낼 수 있습니다) */
    appliedTo: (dayId: string) =>
      mine.some((a) => a.dayId === dayId && a.status !== 'rejected'),
    applicationFor: (dayId: string) => mine.find((a) => a.dayId === dayId) ?? null,
    apply,
    withdraw,
    reload,
  }
}

/**
 * 공연장이 보는 자기 날과 지원함 — 올리기·내리기·지우기·수락·거절.
 *
 * **지금 쓰는 화면이 없습니다.** 이 훅을 쓰던 공연장 화면(L3)은 공연장
 * 로그인과 함께 없어졌습니다 (a33cbb9). 지우지 않고 둔 것은 정한 일이라서
 * 입니다 — 공연장이 가입하기 시작하면 그때 화면을 붙입니다
 * (server/lib/venueDaysApi.js 머리말). 그 전에는 서버가 운영자 토큰이 아닌
 * 부름을 전부 막으니, 이 훅을 불러도 `not_a_venue` 만 돌아옵니다.
 */
export function useVenueDays() {
  const membership = getMembership()
  /*
    공연장은 더 이상 사람 종류가 아닙니다 — 가입·로그인 길을 없애면서
    `MemberKind` 가 같이 사라졌습니다. 그래서 「내가 공연장이다」 라고
    말할 수 있는 사람이 없고, 이 값은 늘 빕니다.

    날을 비워 두는 쪽(공연장)은 비었고, 그 날에 지원하는 쪽(동아리)만
    돌아갑니다. 공연장이 다시 생기면 여기에 그 id 가 들어옵니다.
  */
  const venueId = ''
  const isVenue = Boolean(venueId) && membership?.role === 'manager'

  const [days, setDays] = useState<OpenDayRow[]>([])
  const [applications, setApplications] = useState<ApplicationRow[]>([])
  const [state, setState] = useState<DaysLoad>(isVenue ? 'loading' : 'ready')
  const [busy, setBusy] = useState<string | null>(null)

  const reload = useCallback(async () => {
    if (!isVenue) {
      setDays([])
      setApplications([])
      setState('ready')
      return
    }
    try {
      const [mineRes, appsRes] = await Promise.all([
        callVenueDays<{ days?: ServerDay[] }>('mine', { venueId }),
        callVenueDays<{ applications?: ServerApplication[] }>('applications', { venueId }),
      ])
      setDays((mineRes.days || []).map(toDay))
      setApplications((appsRes.applications || []).map(toApplication))
      setState('ready')
    } catch (e) {
      setDays([])
      setApplications([])
      setState(loadStateOf(e))
    }
  }, [isVenue, venueId])

  useEffect(() => {
    void reload()
  }, [reload])

  const run = useCallback(
    async (key: string, action: string, body: Record<string, unknown>) => {
      if (!isVenue) return { ok: false as const, reason: 'not_manager' as const }
      setBusy(key)
      try {
        await callVenueDays(action, { venueId, ...body })
        await reload()
        return { ok: true as const }
      } catch (e) {
        if (e instanceof NoServerError) return { ok: false as const, reason: 'offline' as const }
        const code = e instanceof JoinApiError ? e.code : 'failed'
        return { ok: false as const, reason: code }
      } finally {
        setBusy(null)
      }
    },
    [isVenue, reload, venueId],
  )

  return {
    days,
    applications,
    state,
    busy,
    isVenue,
    venueName: '', // 공연장은 사람 종류가 아닙니다 — 위 venueId 주석 참고
    /** 날을 올리거나 고칩니다. `dayId` 를 주면 고치는 것입니다 */
    save: (day: {
      dayId?: string
      at: string
      cap: number
      cut: number
      gear: string
      region: string
      note?: string
    }) =>
      run(day.dayId || 'new', 'upsert', {
        dayId: day.dayId ?? '',
        at: fromAtString(day.at),
        cap: day.cap,
        cut: day.cut,
        gear: day.gear,
        region: day.region,
        note: day.note ?? '',
      }),
    setOpen: (dayId: string, open: boolean) => run(dayId, 'set-open', { dayId, open }),
    remove: (dayId: string) => run(dayId, 'delete', { dayId }),
    respond: (applicationId: string, accept: boolean) =>
      run(applicationId, 'respond', { applicationId, accept }),
    pendingFor: (dayId: string) =>
      applications.filter((a) => a.dayId === dayId && a.status === 'pending'),
    reload,
  }
}

/** 왜 안 됐는지 — 화면이 그대로 보여 줄 수 있는 말로 */
export const DAY_ERRORS: Record<string, string> = {
  offline: '서버에 연결하지 못했습니다. 잠시 뒤에 다시 눌러 주세요.',
  not_manager: '운영진만 할 수 있습니다.',
  not_a_venue: '공연장으로 등록한 계정만 날짜를 등록할 수 있습니다.',
  day_not_found: '이 날짜는 더 이상 등록되어 있지 않습니다. 새로고침해 주세요.',
  day_closed: '공연장이 이 날짜를 비공개로 변경했습니다.',
  day_passed: '이미 지난 날짜입니다.',
  already_accepted: '이미 수락된 지원이라 취소할 수 없습니다.',
  already_withdrawn: '상대가 지원을 취소했습니다.',
  not_our_show: '우리 동아리 공연만 입력할 수 있습니다.',
  invalid_show: '어느 공연으로 지원할지 선택해 주세요.',
  invalid_at: '날짜와 시각을 입력해 주세요.',
  failed: '보내지 못했습니다. 다시 눌러 주세요.',
}

export function dayErrorText(reason: string | undefined): string {
  if (!reason) return DAY_ERRORS.failed
  return DAY_ERRORS[reason] ?? DAY_ERRORS.failed
}
