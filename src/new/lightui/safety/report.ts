import { useSyncExternalStore } from 'react'
import { callSafety, hasAuthToken } from '../auth/bandyApi.ts'

/**
 * 신고와 차단.
 *
 * 이용자가 글을 올리는 앱은 네 가지가 있어야 스토어를 통과합니다 — 신고,
 * 차단, 올라온 것을 거를 방법, 그리고 가입할 때 받는 동의 (Apple 1.2,
 * Google 사용자 제작 콘텐츠 정책). 밴디는 채팅 · 방명록 · 동아리 프로필 ·
 * 현장에서 주고받는 프로필이 전부 여기 해당합니다.
 *
 * 차단은 "안 보이게" 가 끝이 아닙니다. 차단한 사람의 글이 목록에서 빠져야
 * 하고, 되돌릴 수 있어야 하고, 어디서 차단했는지와 상관없이 앱 전체에
 * 적용돼야 합니다. 그래서 화면마다 상태를 들지 않고 여기 한 곳에 둡니다.
 *
 * **신고는 서버로 갑니다** (`/api/safety`). 전에는 기기에만 쌓였습니다 —
 * 약관 제3조에 「신고가 들어오면 확인한 뒤 24시간 안에 조치합니다」 라고
 * 적어 두고, 그 신고가 아무에게도 닿지 않았습니다. 운영자는 `S32Admin`
 * 에서 봅니다.
 *
 * 차단은 아직 기기에만 있습니다. 차단은 **보는 쪽에서 거르는 일**이라
 * 기기에 있어도 뜻이 있습니다 (다른 기기에서 같지 않은 건 남은 문제).
 * 신고는 받을 사람이 있어야 뜻이 생겨서 그쪽을 먼저 이었습니다.
 */

const BLOCK_KEY = 'bandy.lightui.blocked'
const REPORT_KEY = 'bandy.lightui.reports'

export interface Blocked {
  id: string
  name: string
  at: string
}

export type ReportKind = 'message' | 'guestbook' | 'profile' | 'club'

export interface Report {
  id: string
  kind: ReportKind
  targetId: string
  targetName: string
  reason: string
  detail?: string
  at: string
}

/** 신고 사유 — 약관 제3조에 적어 둔 것과 같은 목록입니다 */
export const REASONS = [
  '욕설 · 혐오 표현',
  '괴롭힘 · 협박',
  '음란물 · 폭력적인 내용',
  '개인정보를 동의 없이 올림',
  '남의 글 · 사진 · 음원을 무단으로 올림',
  '광고 · 도배 · 사기',
  '그 밖에 불쾌한 내용',
] as const

const listeners = new Set<() => void>()

function read<T>(key: string): T[] {
  try {
    const raw = localStorage.getItem(key)
    const v = raw ? JSON.parse(raw) : []
    return Array.isArray(v) ? (v as T[]) : []
  } catch {
    return []
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    /* 저장이 막혀도 이번 세션 동안은 동작합니다 */
  }
}

let blocked = read<Blocked>(BLOCK_KEY)
/** useSyncExternalStore 는 같은 참조를 돌려줘야 다시 그리지 않습니다 */
let snapshot = blocked

function publish() {
  snapshot = blocked
  listeners.forEach((fn) => fn())
}

function subscribe(fn: () => void) {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}

export function getBlocked() {
  return snapshot
}

export function blockUser(id: string, name: string) {
  if (blocked.some((b) => b.id === id)) return
  blocked = [{ id, name, at: new Date().toISOString() }, ...blocked]
  write(BLOCK_KEY, blocked)
  publish()
  // TODO: 서버에도 올려야 다른 기기에서 같고, 상대가 나를 못 찾습니다
}

export function unblockUser(id: string) {
  blocked = blocked.filter((b) => b.id !== id)
  write(BLOCK_KEY, blocked)
  publish()
}

export function isBlocked(id: string) {
  return snapshot.some((b) => b.id === id)
}

/** 차단한 사람의 것을 목록에서 걸러 냅니다 */
export function withoutBlocked<T>(items: T[], idOf: (item: T) => string): T[] {
  if (snapshot.length === 0) return items
  return items.filter((item) => !isBlocked(idOf(item)))
}

export function useBlocked() {
  const list = useSyncExternalStore(subscribe, getBlocked, getBlocked)
  return {
    blocked: list,
    count: list.length,
    isBlocked: (id: string) => list.some((b) => b.id === id),
    blockUser,
    unblockUser,
  }
}

/** 신고를 보낼 수 있는 상태인지 — 로그인한 사람만 보냅니다 */
export function canReport(): boolean {
  return hasAuthToken()
}

/**
 * 신고를 접수합니다.
 *
 * 서버에 남기고, **보낸 것을 기기에도 적어 둡니다.** 기기 쪽은 「내가 이미
 * 신고했다」 를 보여 주기 위한 것입니다 — 보낸 줄을 모르면 사람은 반응이
 * 없다고 생각하고 같은 것을 또 신고합니다 (입장 처리에서 겪은 그 모양).
 *
 * 로그인을 요구하는 이유: 누가 보낸 신고인지 모르면 한 사람이 싫어하는
 * 동아리를 수백 번 신고해도 가릴 수 없고, 그러면 운영자가 볼 목록이
 * 쓸 수 없게 됩니다.
 */
export async function submitReport(r: Omit<Report, 'id' | 'at'>): Promise<Report> {
  const report: Report = {
    ...r,
    id: `r-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    at: new Date().toISOString(),
  }

  await callSafety('report', {
    kind: r.kind,
    targetId: r.targetId,
    targetName: r.targetName,
    reason: r.reason,
    detail: r.detail ?? '',
  })

  const all = read<Report>(REPORT_KEY)
  write(REPORT_KEY, [report, ...all])
  return report
}

/** 이 기기에서 보낸 신고 — 「이미 신고했어요」 를 적을 때 씁니다 */
export function getReports(): Report[] {
  return read<Report>(REPORT_KEY)
}

export function hasReported(targetId: string): boolean {
  return getReports().some((r) => r.targetId === targetId)
}
