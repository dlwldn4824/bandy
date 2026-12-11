import { useCallback, useEffect, useSyncExternalStore } from 'react'
import { P } from '../paths.ts'
import { callJoins, hasAuthToken, JoinApiError, NoServerError } from '../auth/bandyApi.ts'
import type { ClubRole } from '../auth/membership.ts'

/**
 * 부원 부르기.
 *
 * 부원을 들이려면 참여 코드가 필요한데, 그 코드가 **마이 > 내 동아리 줄에만**
 * 있었습니다. 부원 화면은 「마이 > 내 동아리의 참여 코드를 단톡에 올려 주세요」
 * 라고 다른 화면으로 가라는 말만 했습니다. 부르려고 들어온 화면에서 부를 수
 * 없으면, 그 화면은 할 일을 안 하는 것입니다.
 *
 * 그래서 초대는 **보고 있는 자리에서** 끝나야 합니다 — 코드를 보여 주는 데서
 * 멈추지 않고 복사·문자·공유까지. `InviteSheet.tsx` 가 그 시트입니다.
 *
 * 역할은 **부르는 자리에서** 고릅니다. 코드를 둘로 나누지 않습니다 (까닭은
 * `server/lib/clubJoinsApi.js` 의 초대 칸에 적어 두었습니다). 운영진으로
 * 부르면 서버에 자리를 잡아 두고, 승인 화면이 그걸 읽어 기본값을 운영진으로
 * 둡니다.
 *
 * 서버가 안 붙어 있으면 고른 값이 이 세션 동안만 남습니다. 기기에 적어 두지
 * 않습니다 — 「운영진으로 받겠다」 는 다른 운영진도 봐야 하는 값이라, 참은
 * 서버에만 둡니다.
 */

/** 동아리별로 잡아 둔 자리. 서버가 참이고 이건 베껴 둔 것입니다 */
let held: Record<string, ClubRole> = {}
const listeners = new Set<() => void>()

function publish(next: Record<string, ClubRole>) {
  held = next
  listeners.forEach((fn) => fn())
}

function subscribe(fn: () => void) {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}

/** 같은 동아리를 화면마다 다시 묻지 않습니다 (S26·S27·S18 이 같이 씁니다) */
const asked = new Set<string>()

async function hydrate(clubId: string) {
  if (!clubId || !hasAuthToken()) return
  try {
    const data = await callJoins<{ role: ClubRole; code: string }>('invite', { clubId })
    publish({ ...held, [clubId]: data.role === 'manager' ? 'manager' : 'member' })
  } catch (e) {
    if (e instanceof NoServerError) return
    // 운영진이 아니면 403, 아직 등록 안 된 동아리면 404 입니다. 둘 다
    // 초대 시트가 열릴 자리가 아니라 콘솔에 적을 일도 아닙니다
    if (e instanceof JoinApiError && (e.code === 'not_manager' || e.code === 'club_not_found')) return
    console.warn('[invite] 서버 조회 실패', e)
  }
}

/**
 * 받고 나면 서버는 잡아 둔 자리를 비웁니다 (`decide`). 화면도 같이 비웁니다 —
 * 안 비우면 다음 사람을 받을 때도 「운영진으로」 가 눌린 채로 열립니다.
 */
export function inviteSeatUsed(clubId: string) {
  if (!clubId) return
  publish({ ...held, [clubId]: 'member' })
}

export type InviteSetResult = 'ok' | 'manager_limit' | 'failed'

export function useInviteRole(clubId: string) {
  const role = useSyncExternalStore(
    subscribe,
    () => held[clubId] ?? 'member',
    () => 'member' as ClubRole,
  )

  useEffect(() => {
    if (!clubId || asked.has(clubId)) return
    asked.add(clubId)
    void hydrate(clubId)
  }, [clubId])

  /**
   * 누구로 부를지 고릅니다. 화면은 바로 바뀌고, 서버가 아니라고 하면
   * 다시 읽어 틀린 상태로 남지 않게 합니다.
   */
  const setRole = useCallback(
    async (next: ClubRole): Promise<InviteSetResult> => {
      publish({ ...held, [clubId]: next })
      if (!clubId || !hasAuthToken()) return 'ok'
      try {
        await callJoins('invite', { clubId, role: next })
        return 'ok'
      } catch (e) {
        if (e instanceof NoServerError) return 'ok'
        await hydrate(clubId)
        // 운영진 자리가 꽉 찼습니다 — 잡아 둬도 받을 수 없으니 그렇게 말합니다
        if (e instanceof JoinApiError && e.code === 'manager_limit') return 'manager_limit'
        console.warn('[invite] 자리 잡기 실패', e)
        return 'failed'
      }
    },
    [clubId],
  )

  return { role, setRole }
}

/**
 * 초대 링크 — **참여 코드를 넣는 자리**로 보냅니다.
 *
 * 동아리 페이지로 보내면 받은 사람은 구경만 하고 들어올 길을 못 찾습니다.
 * 로그인하지 않은 사람은 거기서 가입으로 넘어가고, 이름을 적고 돌아옵니다.
 */
export function inviteLink() {
  return `${window.location.origin}${P.clubPick()}`
}

/** 문자·카카오톡에 들어갈 말. 링크는 보내는 쪽에서 따로 붙입니다 */
export function inviteText(clubName: string, code: string, role: ClubRole) {
  const seat = role === 'manager' ? '운영진' : '부원'
  return `${clubName} ${seat}으로 함께해요. 밴디에서 참여 코드 ${code} 를 넣고 신청하면 ${seat}으로 받아 드릴게요.`
}
