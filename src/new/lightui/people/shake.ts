import { useCallback, useEffect, useRef, useState } from 'react'
import { JoinApiError, NoServerError, callShake, hasAuthToken } from '../auth/bandyApi.ts'
import { createShakeCatcher, type Caught } from './shakeSense.ts'

/**
 * 맞대고 흔들기 — 공연장에서 만난 두 사람을 잇습니다.
 *
 * 단추를 누르면 그때만 움직임 센서를 켭니다. 짝을 찾거나 15초가 지날 때까지
 * 듣고, 흔들림이 잡힐 때마다 **마지막 4초**를 보냅니다 (많아야 8번).
 * 짝을 찾고 기억하는 일은 서버가 합니다 (`server/lib/shakeApi.js`).
 *
 * 가속도만 씁니다. 회전 센서가 없는 폰도 있고, 가속도 센서는 거의 모든 폰에
 * 있습니다.
 *
 * 웹에서는 화면이 켜져 있고 이 화면이 떠 있을 때만 센서를 읽을 수 있습니다.
 * 두 사람 다 이 화면을 열고 있어야 합니다.
 */

/** 누르고, 한 사람에게 폰을 건네 겹쳐 쥐고, 흔들 때까지 */
const LISTEN_MS = 15_000
const SENSOR_WAIT_MS = 1500
/** 다 들은 뒤에도 상대가 보내기를 기다리는 시간 */
const LATE_MS = 3000
/** 한 판에 보내는 횟수의 끝 */
const SENDS = 8
/** 상대의 답을 기다리며 묻는 횟수 — 1.5초에 한 번 */
const ANSWER_ASKS = 40

/** 양쪽 화면에 같이 뜨는 그림 — 개수는 서버의 SIGN_COUNT 와 같아야 합니다 */
export const SIGNS = [
  { mark: '🎸', name: '기타' },
  { mark: '🥁', name: '드럼' },
  { mark: '🎤', name: '마이크' },
  { mark: '🎹', name: '건반' },
  { mark: '🎧', name: '헤드폰' },
  { mark: '🎺', name: '트럼펫' },
  { mark: '⚡', name: '번개' },
  { mark: '⭐', name: '별' },
] as const

/**
 * 공연에서 만난 한 사람. **카드 그림은 이 값으로 그립니다** — 파동(−100~100,
 * 50칸) 둘과 포스터 주소가 다 들어 있습니다.
 */
export interface Meeting {
  id: string
  eventId: string
  showTitle: string
  clubName: string
  poster: string
  startsAt: number
  metAt: number | null
  friendId: string
  friendName: string
  myName: string
  myWave: number[]
  friendWave: number[]
  /** 이 사람과 같이 한 공연 수 — 목록에서만 맞습니다 */
  times: number
}

type Reply = {
  ok?: boolean
  state?: 'waiting' | 'matched' | 'made' | 'declined' | 'expired' | 'unclear' | 'need_entry'
  tryId?: string
  matchId?: string
  sign?: number
  answered?: boolean
  meeting?: Meeting
  test?: ShakeTest | null
}

/**
 * 폰으로 재 볼 때만 오는 점수 (미리보기 배포나 SHAKE_TEST=1). null 이면 아직
 * 견줄 상대가 없던 것 — 먼저 보낸 쪽이라, 점수는 상대 화면에 나옵니다.
 */
export type ShakeTest = number

export type Shake =
  | { step: 'idle' }
  | { step: 'listening' }
  | { step: 'finding' }
  | { step: 'matched'; matchId: string; sign: number; answered: boolean }
  | { step: 'made'; meeting: Meeting }
  | { step: 'stopped'; message: string }

const SAY = {
  login: '로그인하면 흔들어서 친구를 남길 수 있습니다.',
  denied:
    '움직임 센서 사용이 꺼져 있습니다. 브라우저를 완전히 닫았다 다시 열고 「허용」 을 눌러 주세요. 카카오톡 안에서 열었다면 Safari 나 Chrome 으로 열어 주세요.',
  noSensor:
    '이 기기나 브라우저에서는 움직임 센서를 읽을 수 없습니다. 카카오톡 안에서 열었다면 Safari 나 Chrome 으로 열어 주세요.',
  noShake: '흔들림이 잡히지 않았습니다. 두 휴대폰을 겹쳐 꽉 쥐고 조금 더 크게 흔들어 주세요.',
  noPartner: '같이 흔든 사람을 찾지 못했습니다. 둘 다 시작을 누른 뒤 맞대고 다시 흔들어 주세요.',
  unclear: '근처에서 비슷하게 흔든 사람이 있어 정하지 못했습니다. 한 번 더 흔들어 주세요.',
  need_entry: '둘 중 한 명은 이 공연의 공연진이거나 입장이 확인된 관객이어야 합니다.',
  declined: '연결하지 않았습니다.',
  noAnswer: '상대가 답하지 않아 끝났습니다. 다시 흔들어 주세요.',
  offline: '서버에 연결하지 못했습니다. 인터넷을 확인하고 다시 해 주세요.',
  many: '너무 여러 번 흔들었습니다. 10분쯤 뒤에 다시 해 주세요.',
  failed: '문제가 생겨 이어 주지 못했습니다. 다시 흔들어 주세요.',
} as const

/** 화면에 적을 까닭이 붙은 멈춤 */
class Stop extends Error {}

function reasonOf(error: unknown): string {
  if (error instanceof Stop) return error.message
  if (error instanceof NoServerError) return hasAuthToken() ? SAY.offline : SAY.login
  if (error instanceof JoinApiError && error.code === 'too_many_requests') return SAY.many
  return SAY.failed
}

const pause = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

/** 아이폰은 **누른 그 자리에서** 물어봐야 창이 뜹니다 — 앞에 await 를 두면 안 됩니다 */
function askSensor(): Promise<boolean> {
  if (typeof DeviceMotionEvent === 'undefined') return Promise.resolve(false)
  const ask = (DeviceMotionEvent as unknown as { requestPermission?: () => Promise<string> }).requestPermission
  if (!ask) return Promise.resolve(true)
  return ask.call(DeviceMotionEvent).then((v) => v === 'granted', () => false)
}

/** 서버 시계와 이 폰 시계의 차이. 세 번 물어 가장 빨리 돌아온 답을 씁니다 */
async function clockGap(): Promise<number> {
  let best = { trip: Infinity, gap: 0 }
  for (let i = 0; i < 3; i++) {
    const from = performance.now()
    const { now } = await callShake<{ now: number }>('ready')
    const to = performance.now()
    if (to - from < best.trip) best = { trip: to - from, gap: now - (from + to) / 2 }
  }
  return best.gap
}

/** 멈출 때까지 듣고, 흔든 구간이 잡힐 때마다 알립니다. 돌려준 함수로 반드시 끕니다 */
function listen(onCaught: (caught: Caught) => void): { heard: () => boolean; stop: () => void } {
  const catcher = createShakeCatcher()
  let heard = false
  const onMotion = (e: DeviceMotionEvent) => {
    // 중력을 뺀 값은 폰마다 셈이 달라 센서가 잰 그대로를 씁니다
    const a = e.accelerationIncludingGravity
    if (a?.x == null || a.y == null || a.z == null) return
    heard = true
    const caught = catcher(performance.now(), [a.x * 10, a.y * 10, a.z * 10])
    if (caught) onCaught(caught)
  }
  window.addEventListener('devicemotion', onMotion)
  return { heard: () => heard, stop: () => window.removeEventListener('devicemotion', onMotion) }
}

/** 흔들기 한 판. 화면을 떠나면 센서도 묻기도 멈춥니다 */
export function useShake(showId: string, onMade: () => void) {
  const [shake, setShake] = useState<Shake>({ step: 'idle' })
  const [test, setTest] = useState<ShakeTest | null | undefined>(undefined)
  const run = useRef<AbortController | null>(null)

  useEffect(() => () => run.current?.abort(), [])

  /** 새 판을 엽니다. 앞 판이 뒤늦게 화면을 바꾸지 못하게 끊습니다 */
  const open = useCallback(() => {
    run.current?.abort()
    const next = new AbortController()
    run.current = next
    return next.signal
  }, [])

  /** 답 하나를 화면으로 옮깁니다. 더 물어봐야 하면 true */
  const show = useCallback(
    (reply: Reply): boolean => {
      if (reply.state === 'waiting') return true
      if (reply.state === 'matched' && reply.matchId) {
        setShake({
          step: 'matched',
          matchId: reply.matchId,
          sign: reply.sign ?? 0,
          answered: reply.answered === true,
        })
        return true
      }
      if (reply.state === 'made' && reply.meeting) {
        setShake({ step: 'made', meeting: reply.meeting })
        onMade()
        return false
      }
      if (reply.state === 'declined') throw new Stop(SAY.declined)
      if (reply.state === 'unclear') throw new Stop(SAY.unclear)
      if (reply.state === 'need_entry') throw new Stop(SAY.need_entry)
      throw new Stop(SAY.noAnswer)
    },
    [onMade],
  )

  const tryId = useRef('')

  /** 상대의 답이 올 때까지 묻습니다 */
  const follow = useCallback(
    async (signal: AbortSignal) => {
      for (let i = 0; i < ANSWER_ASKS; i++) {
        await pause(1500)
        if (signal.aborted) return
        const reply = await callShake<Reply>('status', { tryId: tryId.current })
        if (signal.aborted || !show(reply)) return
      }
      throw new Stop(SAY.noAnswer)
    },
    [show],
  )

  const guard = useCallback(async (signal: AbortSignal, work: () => Promise<void>) => {
    try {
      await work()
    } catch (e) {
      if (!signal.aborted) setShake({ step: 'stopped', message: reasonOf(e) })
    }
  }, [])

  const start = useCallback(() => {
    if (!hasAuthToken()) {
      setShake({ step: 'stopped', message: SAY.login })
      return
    }
    const signal = open()
    const allowed = askSensor()
    void guard(signal, async () => {
      if (!(await allowed)) throw new Stop(typeof DeviceMotionEvent === 'undefined' ? SAY.noSensor : SAY.denied)
      if (signal.aborted) return
      setTest(undefined)
      setShake({ step: 'listening' })
      // 시계 맞추기는 흔드는 동안 같이 합니다. 실패는 보낼 때 드러납니다
      const gap = clockGap()
      gap.catch(() => {})

      // 가장 최근에 흔든 것만 보냅니다 — 보내는 사이에 또 잡히면 새것으로 바꿉니다
      let next: Caught | null = null
      let sent = 0
      let unclear = false
      tryId.current = ''
      const ear = listen((caught) => (next = caught))
      signal.addEventListener('abort', ear.stop)
      const from = performance.now()
      try {
        for (;;) {
          const spent = performance.now() - from
          if (!ear.heard() && spent > SENSOR_WAIT_MS) throw new Stop(SAY.noSensor)
          if (spent > LISTEN_MS) ear.stop()
          if (spent > LISTEN_MS + LATE_MS) break

          let reply: Reply | null = null
          const caught = next as Caught | null
          if (caught && sent < SENDS) {
            next = null
            sent++
            const { trace, endAt } = caught
            // 덜 흔들려 서버가 받지 않은 기록이면 끝내지 않고 계속 듣습니다
            const refused = (e: unknown) => {
              if (e instanceof JoinApiError && e.code === 'invalid_trace') return null
              throw e
            }
            const at = Math.round(endAt + (await gap))
            reply = await callShake<Reply>('start', { eventId: showId, trace, endAt: at }).catch(refused)
            if (reply) {
              tryId.current = reply.tryId ?? ''
              unclear = reply.state === 'unclear'
            }
            const score = reply?.test
            if (score !== undefined && !signal.aborted) {
              setTest((top) => (score === null ? (top ?? null) : Math.max(score, top ?? 0)))
            }
          } else if (tryId.current) {
            reply = await callShake<Reply>('status', { tryId: tryId.current })
          }
          if (signal.aborted) return
          // 짝이 없으면(waiting · unclear · expired) 계속 듣습니다
          if (reply && (reply.state === 'matched' || reply.state === 'made' || reply.state === 'need_entry')) {
            ear.stop()
            navigator.vibrate?.(80)
            if (show(reply)) await follow(signal)
            return
          }
          if (performance.now() - from > LISTEN_MS) setShake({ step: 'finding' })
          for (let i = 0; i < 5 && !next && !signal.aborted; i++) await pause(200)
          if (signal.aborted) return
        }
      } finally {
        ear.stop()
        signal.removeEventListener('abort', ear.stop)
      }
      if (sent === 0) throw new Stop(SAY.noShake)
      // 그만 기다린다고 알려 흔든 기록을 바로 지웁니다. 그 사이 짝이 생겼으면 이어 갑니다
      if (tryId.current) {
        const last = await callShake<Reply>('status', { tryId: tryId.current, stop: true })
        if (signal.aborted) return
        if (last.state !== 'expired') {
          if (show(last)) await follow(signal)
          return
        }
      }
      throw new Stop(unclear ? SAY.unclear : SAY.noPartner)
    })
  }, [follow, guard, open, show, showId])

  const answer = useCallback(
    (matchId: string, yes: boolean) => {
      const signal = open()
      void guard(signal, async () => {
        const reply = await callShake<Reply>('answer', { matchId, yes })
        if (!signal.aborted && show(reply)) await follow(signal)
      })
    },
    [follow, guard, open, show],
  )

  return { shake, test, start, answer }
}

export type MeetingsLoad = 'loading' | 'ready' | 'failed'

/** 내가 공연에서 만난 사람들 — 새로 만난 순 */
export function useMeetings() {
  const [meetings, setMeetings] = useState<Meeting[]>([])
  const [state, setState] = useState<MeetingsLoad>('loading')

  const reload = useCallback(async () => {
    if (!hasAuthToken()) {
      setState('ready')
      return
    }
    try {
      const data = await callShake<{ meetings?: Meeting[] }>('list')
      setMeetings(data.meetings ?? [])
      setState('ready')
    } catch {
      setState('failed')
    }
  }, [])

  useEffect(() => {
    void reload()
  }, [reload])

  const remove = useCallback(
    async (friendId: string) => {
      await callShake('remove', { friendId })
      await reload()
    },
    [reload],
  )

  return { meetings, state, reload, remove }
}
