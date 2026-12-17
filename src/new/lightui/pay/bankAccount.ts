import { useEffect, useSyncExternalStore } from 'react'
import { callJoins, hasAuthToken, NoServerError } from '../auth/bandyApi.ts'
import { getMembership, useMembership } from '../auth/membership.ts'

/**
 * 동아리 입금 계좌.
 *
 * 왜 생겼나
 * ---------
 * 둘이 각자 맞는 일을 하다가 막다른 길이 났습니다.
 *
 *   공연을 열기 전에 계좌가 있어야 한다 — 맞습니다. 계좌 없이 표를 팔면
 *   돈 낼 길이 없는 공연을 파는 것입니다.
 *   목 계좌번호를 띄우면 안 된다 — 맞습니다. 그럴듯한 번호를 보고 누군가는
 *   그리로 보냅니다.
 *
 * 그런데 **계좌를 넣는 자리**가 없었습니다. 그래서 운영진이 예매를 영영
 * 열 수 없었습니다.
 *
 * 그다음에 난 막다른 길
 * ---------------------
 * 자리를 만들었는데 **기기에만** 적었습니다(`localStorage`). 그래서:
 *
 *   - 예매자 기기에는 그 동아리의 계좌가 아예 없습니다. 입금 안내는 늘
 *     「아직 등록 전」 이었고, 돈을 보낼 곳 없는 티켓을 팔고 있었습니다
 *   - 운영진이 폰을 바꾸거나 기록을 지우면 계좌가 사라집니다
 *   - `.env` 의 `VITE_BANK_*` 로 떨어지는 길이 있었는데, 그건 **모든
 *     공연이 같은 계좌**를 보여 주는 길입니다. 없앴습니다
 *
 * 지금은 서버가 참입니다
 * ----------------------
 *   적기   → `clubJoins` 의 `bank-save`. **운영진만** 통과합니다
 *   읽기   → 운영진·부원은 `profile`, 예매자는 **공연 응답에 붙어** 옵니다
 *            (`clubEvents` 의 `get` → `club.bank`, 로그인 없이도 보입니다)
 *
 * 이 파일은 그걸 받아 둔 자리입니다. 화면이 바로 그려지게, 그리고
 * `openChecklist` 처럼 훅 밖에서 묻는 곳이 있어서 한 벌 들고 있습니다.
 *
 * 누구 계좌인가
 * -------------
 * **동아리별입니다.** 한 사람이 동아리를 둘 운영하면 계좌도 둘입니다.
 * 한 벌만 두면 노을 공연 티켓값이 멜로딕 계좌로 들어옵니다.
 */

export interface BankAccount {
  /** 은행 이름 — 「국민」 처럼 짧게 */
  name: string
  account: string
  holder: string
}

/** 계좌번호에 쓸 수 있는 글자 — 서버의 `normalizeBank` 와 같은 규칙입니다 */
const ACCOUNT_RE = /^[0-9][0-9-]*$/

/**
 * 적힌 값이 계좌로 쓸 만한가. 서버가 다시 봅니다 — 여기서 보는 까닭은
 * 틀린 값을 들고 서버까지 다녀와야 알게 되지 않도록 하는 것뿐입니다.
 */
export function bankProblem(b: BankAccount): string | null {
  if (!b.name.trim()) return '은행을 입력해 주세요.'
  if (!b.holder.trim()) return '예금주를 입력해 주세요.'
  const account = b.account.replace(/\s+/g, '')
  if (!account) return '계좌번호를 입력해 주세요.'
  if (!ACCOUNT_RE.test(account) || account.length > 30) {
    return '계좌번호는 숫자와 - 만 입력할 수 있습니다.'
  }
  if (account.replace(/-/g, '').length < 6) return '계좌번호가 너무 짧습니다.'
  return null
}

const filled = (b: BankAccount) => bankProblem(b) === null

/** 어느 동아리 계좌를 볼 것인가 — 안 주면 지금 보고 있는 동아리 */
const keyOf = (clubId?: string) => clubId ?? getMembership()?.clubId ?? ''

/**
 * 서버에서 받아 둔 것. `null` 은 「서버가 아직 등록 전이라고 했다」,
 * 칸이 아예 없는 것은 「아직 안 물어봤다」 입니다. 둘을 구분해야
 * 화면이 「등록 전」 과 「불러오는 중」 을 가려 말할 수 있습니다.
 */
let known: Record<string, BankAccount | null> = {}
let snapshot = known
/** 한 번 물어본 동아리 — 화면마다 다시 묻지 않게 */
const asked = new Set<string>()
const listeners = new Set<() => void>()

function publish() {
  snapshot = known
  listeners.forEach((fn) => fn())
}

const same = (a: BankAccount | null | undefined, b: BankAccount | null) =>
  a?.name === b?.name && a?.account === b?.account && a?.holder === b?.holder

/**
 * 받은 값을 들여놓습니다.
 *
 * 공연 응답(`club.bank`)으로 온 것도 여기로 들어옵니다 — 예매자는
 * `profile` 을 부를 수 없으니(부원이 아닙니다) 그 길이 유일합니다.
 */
export function putBankAccount(clubId: string, bank: BankAccount | null) {
  if (!clubId) return
  const next = bank && filled(bank) ? { ...bank } : null
  const was = known[clubId]
  asked.add(clubId)
  // 같은 값을 다시 들여놓으면서 화면을 흔들지 않습니다
  if (was !== undefined && same(was, next)) return
  known = { ...known, [clubId]: next }
  publish()
}

/** 서버에 물어봅니다 — 운영진·부원 길(`profile`) */
export async function loadBankAccount(clubId: string, { force = false }: { force?: boolean } = {}) {
  if (!clubId) return null
  if (!force && asked.has(clubId)) return known[clubId] ?? null
  // 쪽지가 없으면 물어볼 수 없습니다. 예매자 쪽은 공연 응답으로 들어옵니다.
  if (!hasAuthToken()) return known[clubId] ?? null
  asked.add(clubId)
  try {
    const data = await callJoins<{ bank?: BankAccount | null }>('profile', { clubId })
    putBankAccount(clubId, data.bank ?? null)
  } catch (e) {
    // 다음에 다시 물어볼 수 있게 표시를 거둡니다
    asked.delete(clubId)
    if (!(e instanceof NoServerError)) console.warn('[bank] 계좌 조회 실패', e)
  }
  return known[clubId] ?? null
}

/**
 * 계좌를 적습니다 — **서버에 남습니다.**
 *
 * 서버가 거절하면 들여놓지 않습니다. 화면에만 저장된 것처럼 보이면
 * 운영진은 등록했다고 믿고 예매를 열어 버립니다.
 */
export async function saveBankAccount(next: BankAccount, clubId?: string) {
  const k = keyOf(clubId)
  if (!k) throw new Error('no_club')
  const data = await callJoins<{ bank?: BankAccount | null }>('bank-save', {
    clubId: k,
    name: next.name.trim(),
    account: next.account.replace(/\s+/g, ''),
    holder: next.holder.trim(),
  })
  putBankAccount(k, data.bank ?? null)
  return data.bank ?? null
}

/** 계좌를 내립니다. 내리면 예매도 못 열립니다 — 그게 맞습니다. */
export async function forgetBankAccount(clubId?: string) {
  const k = keyOf(clubId)
  if (!k) return
  await callJoins('bank-save', { clubId: k, clear: true })
  putBankAccount(k, null)
}

export function getBankAccount(clubId?: string): BankAccount | null {
  return known[keyOf(clubId)] ?? null
}

function subscribe(fn: () => void) {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}

const get = () => snapshot

/**
 * 화면에서 씁니다 — 저장하면 그 자리에서 바뀝니다.
 *
 * `clubId` 를 주면 그 동아리 계좌를, 안 주면 지금 보고 있는 동아리 것을
 * 봅니다. 열릴 때 서버에 한 번 물어봅니다.
 *
 * **예매자 화면(입금 안내)은 이 훅을 쓰지 않습니다.** 예매자는 그 동아리
 * 부원이 아니라 `profile` 을 부를 수 없어서, 계좌가 공연 응답에 붙어
 * 옵니다 — `usePublicShow` 를 보세요.
 */
export function useBankAccount(clubId?: string) {
  const all = useSyncExternalStore(subscribe, get, get)
  // 소속도 같이 봅니다 — 동아리를 옮기면 보이는 계좌도 바뀌어야 합니다
  const { membership } = useMembership()
  const id = clubId ?? membership?.clubId ?? ''

  useEffect(() => {
    void loadBankAccount(id)
  }, [id])

  const bank = all[id] ?? null
  return {
    bank,
    ready: bank !== null,
    /**
     * 아직 서버에 물어보는 중 — 「등록 전」 이라고 단정하기 전입니다.
     *
     * 쪽지가 없으면 물어볼 수가 없으니 기다리는 중도 아닙니다. 그 자리에서
     * 「불러오는 중」 으로 굳어 있으면, 로그인하지 않은 화면은 영영 저장을
     * 못 누릅니다.
     */
    loading: id !== '' && all[id] === undefined && hasAuthToken(),
    clubId: id,
    setBankAccount: (next: BankAccount) => saveBankAccount(next, id),
    forgetBankAccount: () => forgetBankAccount(id),
  }
}
