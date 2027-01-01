import { useCallback, useEffect, useSyncExternalStore } from 'react'
import { P } from '../paths.ts'
import { callJoins, hasAuthToken, JoinApiError, NoServerError } from '../auth/bandyApi.ts'
import { refreshMembership, type ClubRole } from '../auth/membership.ts'

/**
 * 부원·운영진 부르기.
 *
 * 초대는 **보고 있는 자리에서** 끝나야 합니다 — 코드를 보여 주는 데서 멈추지
 * 않고 복사·문자·공유까지. `InviteSheet.tsx` 가 그 시트입니다.
 *
 * **코드가 둘입니다.**
 *
 *   부원 코드    동아리에 하나. 단톡에 올려 두고 계속 씁니다 (소속에 들어 있습니다)
 *   운영진 코드  부를 때 만듭니다. 한 사람이 쓰면 사라지고, 이레 뒤에도 사라집니다
 *
 * 전에는 코드를 하나로 두고 「다음에 오는 사람은 운영진으로 받겠다」 를
 * 동아리에 걸어 뒀습니다. 그 표시가 켜진 동안에는 부원 코드를 보고 온
 * 신입도 운영진이 골라진 채로 승인 화면에 떴습니다.
 *
 * 운영진 코드의 참은 서버에만 있습니다. 기기에 적어 두지 않습니다 —
 * 다른 운영진이 없앴거나 누가 이미 썼을 수 있습니다.
 */

export interface ManagerInvite {
  /** 살아 있는 운영진 코드. 없으면 빈 값 */
  code: string
  /** 언제까지 쓸 수 있는지 */
  expiresAt: string | null
  /**
   * 부원 코드 — 서버의 동아리 문서에 적힌 값. 운영진에게만 옵니다.
   * 비어 있으면 운영진이 아니거나 아직 못 읽은 것이라, 소속에 든 코드를 씁니다
   */
  memberCode: string
}

const NONE: ManagerInvite = { code: '', expiresAt: null, memberCode: '' }

/** 동아리별로 받아 둔 운영진 코드. 서버가 참이고 이건 베껴 둔 것입니다 */
let held: Record<string, ManagerInvite> = {}
const listeners = new Set<() => void>()

function publish(next: Record<string, ManagerInvite>) {
  held = next
  listeners.forEach((fn) => fn())
}

function subscribe(fn: () => void) {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}

// interface 가 아니라 type 입니다 — callJoins 가 받는 모양(색인 서명)에 맞아야 합니다
type InviteAnswer = {
  code: string
  managerCode?: string
  managerCodeExpiresAt?: string | null
}

function keep(clubId: string, data: InviteAnswer) {
  publish({
    ...held,
    [clubId]: {
      code: data.managerCode ?? '',
      expiresAt: data.managerCodeExpiresAt ?? null,
      memberCode: data.code ?? '',
    },
  })
}

export type InviteResult = 'ok' | 'manager_limit' | 'failed'

async function ask(clubId: string, body: Record<string, unknown>): Promise<InviteResult> {
  if (!clubId || !hasAuthToken()) return 'failed'
  try {
    keep(clubId, await callJoins<InviteAnswer>('invite', { clubId, ...body }))
    return 'ok'
  } catch (e) {
    if (e instanceof NoServerError) return 'failed'
    // 운영진 자리가 꽉 찼습니다 — 코드를 줘도 받을 수 없으니 그렇게 말합니다
    if (e instanceof JoinApiError && e.code === 'manager_limit') return 'manager_limit'
    // 운영진이 아니면 403, 아직 등록 안 된 동아리면 404 입니다. 둘 다
    // 초대 시트가 열릴 자리가 아니라 콘솔에 적을 일도 아닙니다
    if (e instanceof JoinApiError && (e.code === 'not_manager' || e.code === 'club_not_found')) {
      return 'failed'
    }
    console.warn('[invite] 서버가 받지 않았습니다', e)
    return 'failed'
  }
}

/**
 * 운영진 코드.
 *
 * @param watch 시트가 열려 있을 때만 서버에 묻습니다. 누가 코드를 썼는지는
 *   열 때마다 다시 봐야 압니다 — 쓴 코드를 또 보내면 받은 사람이 헛걸음합니다.
 */
export function useManagerInvite(clubId: string, watch: boolean) {
  const invite = useSyncExternalStore(
    subscribe,
    () => held[clubId] ?? NONE,
    () => NONE,
  )

  useEffect(() => {
    if (!watch || !clubId) return
    void ask(clubId, {})
  }, [watch, clubId])

  /** 살아 있는 코드가 없으면 하나 받습니다. 있으면 그것을 그대로 씁니다 */
  const issue = useCallback(() => ask(clubId, { role: 'manager' }), [clubId])
  /** 보낸 코드를 못 쓰게 하고 새로 받습니다 — 엉뚱한 곳에 보냈을 때 */
  const renew = useCallback(() => ask(clubId, { renew: true }), [clubId])

  /** 부원 코드를 새로 받습니다 — 전에 보낸 링크는 그때부터 못 씁니다 */
  const renewMember = useCallback(async () => {
    const r = await ask(clubId, { renewMember: true })
    // 소속이 들고 있는 코드도 맞춥니다 — 다른 화면도 새 코드를 보여야 합니다
    if (r === 'ok') void refreshMembership()
    return r
  }, [clubId])

  return { invite, issue, renew, renewMember }
}

/**
 * 초대 링크 — **코드를 넣는 자리**로 보내고, 코드도 미리 적어 둡니다.
 *
 * 동아리 페이지로 보내면 받은 사람은 구경만 하고 들어올 길을 못 찾습니다.
 * 코드를 주소에 실어 두면 받은 사람이 받아 적다 틀릴 일이 없습니다.
 */
export function inviteLink(code = '') {
  const base = `${window.location.origin}${P.clubPick()}`
  return code ? `${base}?code=${encodeURIComponent(code)}` : base
}

/** 문자·카카오톡에 들어갈 말. 링크는 보내는 쪽에서 따로 붙입니다 */
export function inviteText(clubName: string, code: string, role: ClubRole) {
  if (role === 'manager') {
    return `${clubName} 운영진으로 초대합니다. 밴디에서 운영진 코드 ${code} 를 입력하면 바로 운영진이 됩니다. 한 번만 쓸 수 있는 코드입니다.`
  }
  return `${clubName} 부원으로 초대합니다. 아래 링크로 들어와 실명을 입력하고 신청해 주세요. (참여 코드 ${code})`
}
