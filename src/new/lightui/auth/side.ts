import type { JoinSide } from '../../mocks/auth.ts'

/**
 * 가입할 때 고른 쪽 — 관객 · 동아리 · 공연장 중 어디인지.
 *
 * 주소의 `?as=` 로 들고 다니지만, 카카오에 다녀오는 동안에는 그 주소가 사라집니다.
 * (카카오는 `/ui/auth/kakao?code=…` 로만 돌려보냅니다.) 그래서 고른 순간 한 번
 * 적어 두고, 돌아와서 읽습니다.
 *
 * 온보딩을 마치면 지웁니다 — 다음에 들어올 때까지 남아 있을 이유가 없습니다.
 */

const KEY = 'bandy.lightui.joinSide'

export function rememberSide(side: JoinSide) {
  try {
    localStorage.setItem(KEY, side)
  } catch {
    /* 저장이 막혀도 이번 화면에서는 ?as= 로 넘어갑니다 */
  }
}

export function recallSide(): JoinSide | undefined {
  try {
    const v = localStorage.getItem(KEY)
    if (v === 'audience' || v === 'club' || v === 'venue') return v
  } catch {
    /* 사생활 보호 모드 등 */
  }
  return undefined
}

export function forgetSide() {
  try {
    localStorage.removeItem(KEY)
  } catch {
    /* 지우지 못해도 다음 가입 때 덮어씁니다 */
  }
}

/**
 * 주소에 적힌 쪽만. 적어 둔 것은 안 봅니다.
 *
 * `readSide` 는 기억해 둔 쪽까지 집습니다. 가입 중에는 그게 맞지만,
 * 가입을 마친 사람이 「내 정보」 로 들어올 때는 틀립니다 — 옛날에
 * 「동아리」 로 시작했다는 이유로 가입 깔때기에 다시 들어갑니다.
 */
export function parseSide(param: string | null): JoinSide | undefined {
  if (param === 'audience' || param === 'club' || param === 'venue') return param
  return undefined
}

/** 주소의 `?as=` 가 먼저, 없으면 적어 둔 것 */
export function readSide(param: string | null): JoinSide | undefined {
  if (param === 'audience' || param === 'club' || param === 'venue') return param
  return recallSide()
}
