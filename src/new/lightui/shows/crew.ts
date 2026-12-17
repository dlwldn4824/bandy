import { useCallback, useEffect, useState } from 'react'
import { callEvents, JoinApiError, NoServerError } from '../auth/bandyApi.ts'
import { getSession } from '../auth/kakao.ts'

/**
 * 공연진 — **그 공연에 서는 사람.**
 *
 * 부원으로 들어온 사람이 자기가 서는 공연을 볼 길이 없었습니다. 셋리스트와
 * 입장 시각은 운영진 화면에만 있어서, 서는 사람이 「몇 시에 와요?」 를
 * 단체 대화방에서 다시 물어야 했습니다.
 *
 * 공연 정보를 보여 주려고 그 사람을 운영진으로 올리면, 예매자 연락처와
 * 입금 확인까지 같이 넘어갑니다 — 공연이 끝난 뒤에도 남습니다. 그래서
 * 공연마다 따로 적습니다. 공연진은 **보는 것만** 합니다.
 *
 * 막는 쪽은 서버입니다(`clubEventsApi.js`). 여기서 단추를 숨기는 것은
 * 그 다음 일입니다 — 주소를 치면 화면은 그냥 열립니다.
 */

export interface CrewRow {
  id: string
  eventId: string
  clubId: string
  userId: string
  name: string
  initial: string
  /** 무엇으로 서는지 — 「보컬」 「드럼」. 비어 있을 수 있습니다 */
  part: string
  createdAt: number
}

/** 공연진이 보는 공연. 예매 수·예매자는 들어 있지 않습니다 */
export interface CrewShow {
  id: string
  clubId: string
  clubName: string
  title: string
  startsAt: number
  doorsAt: string
  venueName: string
  venueAddress: string
  /** 공연 소개 */
  description: string
  /** 셋리스트 — 한 줄에 한 곡 (`S10bShowEdit` 에서 적습니다). 옛 공연에는 없습니다 */
  setlist?: string
  poster: string
  stage: string
  /** 내가 무엇으로 서는지 — `my-crew-shows` 에만 들어옵니다 */
  part?: string
}

export type CrewLoad =
  | { state: 'loading' }
  | { state: 'ready'; crew: CrewRow[]; youAreCrew: boolean; youAreManager: boolean; show: CrewShow }
  | { state: 'denied'; message: string }
  | { state: 'error'; message: string }

export type MyCrewLoad =
  | { state: 'loading' }
  | { state: 'ready'; shows: CrewShow[] }
  | { state: 'error'; message: string }

/** 로그인하지 않았으면 서버에 물어볼 신원이 없습니다 */
const NEED_SIGN_IN = '로그인하면 내가 출연하는 공연을 볼 수 있습니다.'

function code(error: unknown): string {
  return error instanceof JoinApiError ? error.code : ''
}

function crewFailMessage(error: unknown): string {
  if (error instanceof NoServerError) {
    return '서버에 연결하지 못했습니다. 인터넷을 확인하고 다시 불러오세요.'
  }
  const c = code(error)
  if (c === 'not_crew') return '이 공연의 공연진과 동아리 운영진만 볼 수 있습니다.'
  if (c === 'event_not_found') return '그 공연을 찾지 못했습니다.'
  if (c === 'invalid_event_id') return '어느 공연인지 알 수 없습니다.'
  return '공연 정보를 불러오지 못했습니다. 잠시 뒤 다시 불러오세요.'
}

/** 명단을 고치려다 막힌 까닭 — 운영진 화면에서 그 자리에 적습니다 */
export function setCrewFailMessage(error: unknown): string {
  if (error instanceof NoServerError) {
    return '서버에 연결하지 못해 명단을 저장하지 못했습니다. 인터넷을 확인하고 다시 눌러 주세요.'
  }
  const c = code(error)
  if (c === 'not_a_manager') return '이 동아리 운영진만 공연진을 정할 수 있습니다.'
  if (c === 'too_many_crew') return '한 공연에 올릴 수 있는 사람은 60명까지입니다.'
  if (c === 'event_not_found') return '그 공연을 찾지 못했습니다.'
  if (c === 'forbidden') return '다른 동아리의 공연입니다.'
  if (c === 'invalid_event_id') return '어느 공연인지 알 수 없습니다.'
  return '명단을 저장하지 못했습니다. 잠시 뒤 다시 눌러 주세요.'
}

/** 셋리스트를 줄로 가릅니다. 빈 줄은 버립니다 */
export function setlistLines(description: string): string[] {
  return description
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
}

/**
 * 이 공연의 공연진 명단과 공연 정보.
 *
 * 서버가 막은 것(`not_crew`)은 `denied` 로 돌려줍니다 — 「다시 불러오기」
 * 를 눌러도 달라지지 않는 일이라, 불러오기 실패와 같은 자리에 두면
 * 사람이 계속 누릅니다.
 */
export function useEventCrew(eventId: string) {
  const [load, setLoad] = useState<CrewLoad>({ state: 'loading' })
  const [tick, setTick] = useState(0)

  useEffect(() => {
    if (!eventId) {
      setLoad({ state: 'error', message: '어느 공연인지 알 수 없습니다.' })
      return
    }
    if (!getSession()) {
      setLoad({ state: 'denied', message: NEED_SIGN_IN })
      return
    }
    let alive = true
    setLoad({ state: 'loading' })
    const run = async () => {
      try {
        const data = await callEvents<{
          crew?: CrewRow[]
          youAreCrew?: boolean
          youAreManager?: boolean
          show?: CrewShow
        }>('event-crew', { eventId })
        if (!alive) return
        if (!data.show) {
          setLoad({ state: 'error', message: '공연 정보가 비어 있습니다.' })
          return
        }
        setLoad({
          state: 'ready',
          crew: data.crew ?? [],
          youAreCrew: data.youAreCrew === true,
          youAreManager: data.youAreManager === true,
          show: data.show,
        })
      } catch (e) {
        if (!alive) return
        if (code(e) === 'not_crew') {
          setLoad({ state: 'denied', message: crewFailMessage(e) })
          return
        }
        setLoad({ state: 'error', message: crewFailMessage(e) })
      }
    }
    void run()
    return () => {
      alive = false
    }
  }, [eventId, tick])

  const reload = useCallback(() => setTick((n) => n + 1), [])
  return { load, reload }
}

/** 내가 서는 공연들 — 「내 티켓」 에서 부릅니다 */
export function useMyCrewShows() {
  const [load, setLoad] = useState<MyCrewLoad>({ state: 'loading' })
  const [tick, setTick] = useState(0)

  useEffect(() => {
    // 로그인 전에는 부르지 않습니다. 서버의 401 은 「쪽지가 틀렸다」 로
    // 읽혀서, 들고 있던 로그인 쪽지까지 지웁니다 (`bandyApi.ts`).
    if (!getSession()) {
      setLoad({ state: 'ready', shows: [] })
      return
    }
    let alive = true
    setLoad({ state: 'loading' })
    const run = async () => {
      try {
        const data = await callEvents<{ shows?: CrewShow[] }>('my-crew-shows')
        if (alive) setLoad({ state: 'ready', shows: data.shows ?? [] })
      } catch (e) {
        if (alive) setLoad({ state: 'error', message: crewFailMessage(e) })
      }
    }
    void run()
    return () => {
      alive = false
    }
  }, [tick])

  const reload = useCallback(() => setTick((n) => n + 1), [])
  return { load, reload }
}

/**
 * 공연진을 정합니다 — 운영진만. 보낸 명단이 그 공연의 명단이 됩니다
 * (빠진 사람은 지워집니다).
 *
 * 부원이 아닌 id 는 서버가 쓰지 않고 `notMembers` 로 돌려줍니다. 화면은
 * 그 자리에서 까닭을 말합니다 — 조용히 빠지면 저장된 줄 알고 넘어갑니다.
 */
export async function setCrew(
  clubId: string,
  eventId: string,
  userIds: string[],
  parts: Record<string, string> = {},
): Promise<{ crew: CrewRow[]; notMembers: string[] }> {
  const data = await callEvents<{ crew?: CrewRow[]; notMembers?: string[] }>('club-set-crew', {
    clubId,
    eventId,
    userIds,
    parts,
  })
  return { crew: data.crew ?? [], notMembers: data.notMembers ?? [] }
}
