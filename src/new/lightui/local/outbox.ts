import { useSyncExternalStore } from 'react'
import { callEvents, JoinApiError, NoServerError } from '../auth/bandyApi.ts'

/**
 * 아직 서버에 못 올린 일.
 *
 * **공연장은 인터넷이 잘 안 됩니다.** 지하에서 한 칸으로 입장을 받습니다.
 * 그때 서버를 못 부르면 둘 중 하나가 됩니다 — 입장 처리가 멈춰서 입구에
 * 줄이 서거나, 올라간 척하고 공연이 끝난 뒤에 아무 기록도 없습니다.
 *
 * 그래서 **기기에 먼저 적고 연결되면 올립니다.** 다만 올라간 척하지는
 * 않습니다. 아직 못 올린 것이 몇 건인지 화면에 그대로 보여 줍니다
 * (`usePending`). 그게 이 파일의 전부입니다.
 *
 * 서버가 **거절한** 것은 다시 보내지 않습니다. 같은 것을 백 번 더 보내도
 * 같은 대답이 옵니다. 대신 까닭을 들고 있다가 화면이 그 자리에서 말해
 * 줍니다 — 왜 막혔고 무엇을 하면 풀리는지.
 *
 * 한 일이 남지 않으면 안 한 것과 같습니다 (`local/remember.ts`).
 */

export interface Pending {
  /** 기기에서 붙인 번호 */
  id: string
  /** 같은 대상에 대한 같은 일 — 두 번 누르면 뒤엣것만 남습니다 */
  key: string
  action: string
  body: Record<string, unknown>
  /** 적어 둔 시각 */
  at: number
  tries: number
  /**
   * 서버가 거절한 까닭(`JoinApiError.code`). 있으면 다시 안 보냅니다 —
   * 사람 말로 바꾸는 건 부르는 쪽이 합니다.
   */
  error?: string
}

const KEY = 'bandy.lightui.outbox'
const listeners = new Set<() => void>()

function read(): Pending[] {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) return JSON.parse(raw) as Pending[]
  } catch {
    /* 사생활 보호 모드 등 */
  }
  return []
}

let current = read()
let snapshot = current

function publish() {
  snapshot = current
  try {
    localStorage.setItem(KEY, JSON.stringify(current))
  } catch {
    /*
      저장이 막혔습니다. 이번 세션 동안은 메모리로 돕니다 — 그래도 올라가지
      않은 건수는 그대로 보이니 올라간 척은 아닙니다.
    */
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

/** 아직 안 올라간 일 — 거절당한 것까지 그대로 */
export function pendingNow(): Pending[] {
  return snapshot
}

/**
 * 올릴 일을 적어 둡니다.
 *
 * `key` 가 같은 것이 이미 있으면 **갈아 끼웁니다.** 입장시켰다가 바로
 * 물리면 둘 다 올릴 것이 아니라 뒤엣것만 올려야 합니다.
 */
export function remember(action: string, body: Record<string, unknown>, key: string) {
  const item: Pending = {
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    key,
    action,
    body,
    at: Date.now(),
    tries: 0,
  }
  current = [...current.filter((p) => p.key !== key), item]
  publish()
  void flush()
}

/** 올리기를 그만둡니다 — 거절당한 것을 운영진이 치울 때 */
export function forget(id: string) {
  current = current.filter((p) => p.id !== id)
  publish()
}

let flushing = false

/**
 * 적어 둔 것을 차례로 올립니다.
 *
 * 차례대로 보냅니다 — 입장시켰다가 물린 두 건이 뒤집히면 안 들어온
 * 사람이 들어온 것으로 남습니다. 서버가 아예 없으면(끊김) 그 자리에서
 * 멈추고 다음 기회에 다시 옵니다.
 */
export async function flush(): Promise<void> {
  if (flushing) return
  flushing = true
  try {
    for (const item of [...current]) {
      if (item.error) continue
      // 그사이 갈아 끼워졌으면 그건 다음 바퀴에서 보냅니다
      if (!current.some((p) => p.id === item.id)) continue
      try {
        await callEvents(item.action, item.body)
        current = current.filter((p) => p.id !== item.id)
        publish()
      } catch (e) {
        if (e instanceof NoServerError) {
          // 아직 끊겨 있습니다. 센 횟수만 올리고 다음 기회에.
          current = current.map((p) => (p.id === item.id ? { ...p, tries: p.tries + 1 } : p))
          publish()
          return
        }
        const code = e instanceof JoinApiError ? e.code : 'server_error'
        current = current.map((p) =>
          p.id === item.id ? { ...p, tries: p.tries + 1, error: code } : p,
        )
        publish()
      }
    }
  } finally {
    flushing = false
  }
}

/**
 * 다시 붙었을 때 올립니다.
 *
 * 공연장 와이파이는 끊겼다 붙었다 합니다. 사람이 버튼을 눌러야 올라가면
 * 그 버튼을 아무도 안 누릅니다.
 */
if (typeof window !== 'undefined') {
  window.addEventListener('online', () => void flush())
  // 화면을 다시 켰을 때 — 폰을 주머니에 넣었다 꺼내는 동안 붙었을 수 있습니다
  window.addEventListener('focus', () => void flush())
  void flush()
}

/** 못 올린 일 — 화면이 건수를 보여 줄 때 */
export function usePending(action?: string) {
  const all = useSyncExternalStore(subscribe, get, get)
  const mine = action ? all.filter((p) => p.action === action) : all
  return {
    all: mine,
    /** 올라가기를 기다리는 것 */
    waiting: mine.filter((p) => !p.error),
    /** 서버가 거절해서 더 안 보내는 것 */
    refused: mine.filter((p) => p.error),
    /** 지금 한 번 더 올려 봅니다 */
    retry: () => void flush(),
  }
}
