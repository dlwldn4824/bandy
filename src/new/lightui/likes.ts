import { useSyncExternalStore } from 'react'
import { callEvents, getAuthToken, JoinApiError } from './auth/bandyApi.ts'
import { getSession } from './auth/kakao.ts'
import { onCameBack } from './cameBack.ts'

/**
 * 찜한 공연.
 *
 * 홈의 포스터와 공연 상세의 하트가 같은 것을 가리킵니다. 예전에는 홈 하트가
 * 그냥 그림이었고(눌러도 카드가 열렸습니다), 상세의 하트는 화면을 나가면
 * 잊어버렸습니다.
 *
 * 그다음에는 기기에만 남았습니다. 폰에서 찜해 두고 노트북으로 로그인하면
 * 하나도 안 보였습니다. 이제 로그인한 사람의 찜은 서버에도 적습니다
 * (`/api/club-events` 의 `my-likes` · `my-likes-update`).
 *
 * 도는 방식은 이렇습니다.
 *
 *   로그인 안 한 사람   예전처럼 기기에만 둡니다.
 *   하트를 누르면       화면을 먼저 바꾸고 서버에 올립니다. 못 올린 것은
 *                       `pending` 에 남겨 두었다가 다음에 다시 올립니다.
 *   앱을 열 때·로그인 뒤 서버 목록을 읽어 기기 목록을 그것으로 바꿉니다.
 *                       다른 기기에서 뺀 찜이 여기 남아 있다가 되살아나면
 *                       안 되기 때문입니다.
 *
 * 기기의 목록을 서버로 올려 합치는 것은 **한 번뿐**입니다. 로그인하기 전에
 * 찜해 둔 것을 그 계정으로 처음 맞출 때입니다. 그 뒤로 서버에 올라가는 것은
 * 사람이 직접 누른 것(`pending`)밖에 없습니다.
 *
 * **계정이 섞이지 않게** 기기 목록이 누구 것인지(`owner`)를 같이 적습니다.
 * 다른 계정으로 들어오면 기기 목록을 올리지 않고 버린 뒤 그 계정의 서버
 * 목록을 받습니다. 로그아웃은 `bandy.lightui.` 로 시작하는 키를 전부
 * 지우므로(`auth/kakao.ts` 의 `signOut`) 아래 두 키도 같이 지워집니다.
 *
 * 밖으로 내놓는 것(`getLikes` · `toggleLike` · `useLikes`)의 모양은 기기에만
 * 두던 때와 같습니다. 화면은 서버가 붙었는지 모르고 씁니다.
 */

const KEY = 'bandy.lightui.likes'
/** 목록의 주인과 아직 못 올린 것. 로그아웃이 같이 지우도록 앞머리를 맞춥니다 */
const SYNC_KEY = 'bandy.lightui.likes.sync'
/** 서버가 한 번에 받는 개수 (`server/lib/userRecord.js` 의 `LIKES_MAX`) */
const BATCH = 300

interface SyncState {
  /** 이 기기의 찜 목록이 누구 것인지. 빈 글자면 로그인 없이 찜한 목록입니다 */
  owner: string
  /** 그 계정으로 서버와 한 번 맞췄는지. 기기 목록을 올려 합치는 건 그 전 한 번뿐입니다 */
  merged: boolean
  /** 눌렀지만 서버가 아직 못 받은 것. 공연 id → 찜했는지(true) 뺐는지(false) */
  pending: Map<string, boolean>
}

interface LikesReply {
  ok?: boolean
  error?: string
  uid?: string
  likes?: unknown
  [key: string]: unknown
}

const listeners = new Set<() => void>()

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((x): x is string => typeof x === 'string') : []
}

function read(): string[] {
  try {
    const raw = localStorage.getItem(KEY)
    return strings(raw ? JSON.parse(raw) : [])
  } catch {
    return []
  }
}

function readSync(): SyncState {
  const fresh: SyncState = { owner: '', merged: false, pending: new Map() }
  try {
    const raw = localStorage.getItem(SYNC_KEY)
    if (!raw) return fresh
    const v = JSON.parse(raw) as { owner?: unknown; merged?: unknown; pending?: unknown }
    const pending = new Map<string, boolean>()
    if (Array.isArray(v.pending)) {
      for (const row of v.pending) {
        if (Array.isArray(row) && typeof row[0] === 'string' && typeof row[1] === 'boolean') {
          pending.set(row[0], row[1])
        }
      }
    }
    return {
      owner: typeof v.owner === 'string' ? v.owner : '',
      merged: v.merged === true,
      pending,
    }
  } catch {
    return fresh
  }
}

let likes = read()
let sync = readSync()
/** useSyncExternalStore 는 같은 참조를 돌려줘야 다시 그리지 않습니다 */
let snapshot = likes

function same(a: string[], b: string[]) {
  return a.length === b.length && a.every((id, i) => id === b[i])
}

function store() {
  try {
    localStorage.setItem(KEY, JSON.stringify(likes))
    localStorage.setItem(
      SYNC_KEY,
      JSON.stringify({ owner: sync.owner, merged: sync.merged, pending: [...sync.pending] }),
    )
  } catch {
    /* 저장이 막혀도 이번 세션 동안은 동작합니다 */
  }
}

function publish() {
  store()
  // 내용이 같으면 참조를 그대로 둡니다. 서버 목록을 읽을 때마다 다시 그릴 까닭이 없습니다
  if (same(snapshot, likes)) {
    likes = snapshot
    return
  }
  snapshot = likes
  listeners.forEach((fn) => fn())
}

/**
 * 지금 로그인한 사람의 id 를 돌려주고, 목록의 주인이 바뀌었으면 정리합니다.
 *
 * 화면을 그릴 때마다 지나가는 자리(`getLikes`)에서도 부릅니다. 로그인은
 * 화면을 다시 열지 않고도 일어나는데, 그 순간을 알려 주는 데가 없어서
 * 읽을 때마다 견줘 봅니다. 앞사람의 하트가 다음 사람 화면에 한 번이라도
 * 그려지면 안 되므로 서버 대답을 기다리지 않고 여기서 바로 비웁니다.
 */
function claim(): string | null {
  const me = getSession()?.id || null
  if (!me || me === sync.owner) return me

  /*
    주인이 없던 목록은 로그인하기 전에 찜해 둔 것입니다. 이 사람 것으로
    삼고, 서버와 처음 맞출 때 올립니다.
    주인이 따로 있던 목록은 다른 계정의 것이니 버립니다. 못 올린 것도 같이
    버립니다. 남의 계정으로 올라가면 안 됩니다.
  */
  if (sync.owner) likes = []
  sync = { owner: me, merged: false, pending: new Map() }
  snapshot = likes
  store()
  // 그리는 도중일 수 있어서 알리는 것은 한 박자 뒤에 합니다
  queueMicrotask(() => {
    listeners.forEach((fn) => fn())
    void syncLikes()
  })
  return me
}

export function getLikes() {
  claim()
  return snapshot
}

export function toggleLike(showId: string) {
  const me = claim()
  const liked = !likes.includes(showId)
  likes = liked ? [...likes, showId] : likes.filter((id) => id !== showId)
  if (me) {
    // 같은 공연을 다시 누르면 뒤에 누른 것만 남습니다
    const pending = new Map(sync.pending)
    pending.set(showId, liked)
    sync = { ...sync, pending }
  }
  publish()
  if (me) void syncLikes()
}

/* ─────────────────────── 서버와 맞추기 ─────────────────────── */

/**
 * 이번에 앱을 연 뒤로 서버가 「이 쪽지는 이 사람 것」 이라고 답해 준 쪽지.
 * 이게 지금 쪽지와 같아야 서버에 씁니다.
 */
let confirmedToken: string | null = null
/**
 * 기기가 아는 로그인과 다른 사람의 것으로 드러난 쪽지.
 *
 * 쪽지를 못 받은 채 다른 계정으로 들어온 기기에는 앞사람의 쪽지가 남아
 * 있을 수 있습니다. 그 쪽지로 쓰면 이 사람의 찜이 앞사람 계정에 올라갑니다.
 * 그래서 쓰기 전에 한 번 읽어 누구 쪽지인지 보고, 다르면 이 쪽지로는 더
 * 부르지 않습니다. 찜은 기기에만 남습니다.
 */
let strangerToken: string | null = null

/** 서버 목록에 아직 못 올린 것을 얹습니다. 눌러 둔 하트가 읽는 사이에 꺼지면 안 됩니다 */
function withPending(server: string[]): string[] {
  const out = server.filter((id) => sync.pending.get(id) !== false)
  for (const [id, liked] of sync.pending) {
    if (liked && !out.includes(id)) out.push(id)
  }
  return out
}

/** 보낸 것을 지웁니다. 보내는 사이에 다시 누른 것은 남겨서 다음에 보냅니다 */
function settle(sent: [string, boolean][]) {
  const pending = new Map(sync.pending)
  for (const [id, liked] of sent) {
    if (pending.get(id) === liked) pending.delete(id)
  }
  sync = { ...sync, pending }
}

let running: Promise<void> | null = null
let again = false
let lastTryAt = 0

async function syncOnce(): Promise<void> {
  const me = claim()
  const token = getAuthToken()
  // 로그인을 안 했거나 쪽지가 없으면 기기에만 둡니다
  if (!me || !token || token === strangerToken) return
  lastTryAt = Date.now()

  /** 대답이 지금 로그인한 사람의 것인지. 기다리는 사이에 계정이 바뀌었을 수도 있습니다 */
  const mine = (out: LikesReply) => {
    if (out.uid !== me) {
      strangerToken = token
      return false
    }
    if (claim() !== me || getAuthToken() !== token) {
      again = true
      return false
    }
    confirmedToken = token
    return true
  }

  let sent: [string, boolean][] = []
  try {
    if (!sync.merged || sync.pending.size === 0 || confirmedToken !== token) {
      const out = await callEvents<LikesReply>('my-likes')
      if (!mine(out)) return
      const server = strings(out.likes)
      if (!sync.merged) {
        /*
          이 계정으로 처음 맞춥니다. 기기에 있던 찜 가운데 서버에 없는 것을
          「올릴 것」 으로 적습니다. 여기서 한 번 적고 나면 기기 목록을
          통째로 올리는 일은 다시 없습니다.
        */
        const pending = new Map(sync.pending)
        for (const id of likes) {
          if (!server.includes(id) && !pending.has(id)) pending.set(id, true)
        }
        sync = { ...sync, merged: true, pending }
      }
      likes = withPending(server)
      publish()
    }
    if (sync.pending.size === 0) return

    sent = [...sync.pending].slice(0, BATCH)
    const out = await callEvents<LikesReply>('my-likes-update', {
      add: sent.filter(([, liked]) => liked).map(([id]) => id),
      remove: sent.filter(([, liked]) => !liked).map(([id]) => id),
    })
    if (!mine(out)) return
    settle(sent)
    // 서버가 안 받은 것(상한을 넘긴 찜)은 돌려받은 목록에 없습니다. 그대로 따릅니다
    likes = withPending(strings(out.likes))
    publish()
    // 보내는 사이에 누른 것, 한 번에 못 실은 것이 남았으면 이어서 보냅니다
    if (sync.pending.size > 0) again = true
  } catch (e) {
    /*
      서버가 「받을 수 없는 모양」 이라고 한 것은 다시 보내도 같은 대답입니다.
      지우고, 다음 바퀴에 서버 목록을 읽어 그것을 따릅니다.

      그 밖에는 끊겼거나 서버가 잠깐 못 받은 것입니다. 기기 값과 올릴 것을
      그대로 두고 다음 기회에 다시 옵니다.
    */
    if (e instanceof JoinApiError && e.code === 'invalid_payload' && sent.length > 0) {
      settle(sent)
      store()
      again = true
    }
  }
}

/**
 * 서버와 찜을 맞춥니다. 앱을 열 때, 로그인한 것을 알아챘을 때, 하트를
 * 누를 때, 연결이 돌아왔을 때 스스로 부르므로 화면이 따로 부를 일은 거의
 * 없습니다.
 *
 * 한 번에 하나만 돕니다. 도는 중에 또 부르면 끝난 뒤 한 번 더 돕니다.
 */
export function syncLikes(): Promise<void> {
  if (running) {
    again = true
    return running
  }
  running = (async () => {
    try {
      do {
        again = false
        await syncOnce()
      } while (again)
    } finally {
      running = null
    }
  })()
  return running
}

/** 이 쪽지로 아직 서버와 맞춰 본 적이 없으면 맞춥니다. 끊겨 있을 때 연달아 부르지는 않습니다 */
function wake() {
  const token = getAuthToken()
  if (!token || token === confirmedToken || token === strangerToken) return
  if (Date.now() - lastTryAt < 15_000) return
  void syncLikes()
}

function subscribe(fn: () => void) {
  listeners.add(fn)
  wake()
  return () => {
    listeners.delete(fn)
  }
}

if (typeof window !== 'undefined') {
  // 연결이 돌아오면 끊긴 동안 누른 하트를 올립니다
  window.addEventListener('online', () => void syncLikes())
  /*
    화면으로 돌아오면 다시 읽습니다. 그사이 다른 기기에서 찜을 바꿨을 수
    있습니다. 올릴 것이 없으면 10초에 한 번만 읽습니다. 폰은 앱을 오갈 때
    focus 가 안 올 때가 있어 `onCameBack` 으로도 읽습니다.
  */
  window.addEventListener('focus', () => {
    if (sync.pending.size > 0 || Date.now() - lastTryAt > 10_000) void syncLikes()
  })
  onCameBack(() => void syncLikes())
  // 다른 탭이 고친 것을 따라갑니다. 안 따라가면 이 탭이 옛 목록으로 덮어씁니다
  window.addEventListener('storage', (e) => {
    if (e.key !== null && e.key !== KEY && e.key !== SYNC_KEY) return
    likes = read()
    sync = readSync()
    if (same(snapshot, likes)) {
      likes = snapshot
      return
    }
    snapshot = likes
    listeners.forEach((fn) => fn())
  })
  claim()
  void syncLikes()
}

export function useLikes() {
  const current = useSyncExternalStore(subscribe, getLikes, getLikes)
  return {
    likes: current,
    count: current.length,
    isLiked: (showId: string) => current.includes(showId),
    toggleLike,
  }
}
