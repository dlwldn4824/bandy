/** 출생연도 고르는 칸 — 나이대별 가입자를 보려고 받습니다. 만 14세 미만은 고를 수 없습니다 */
const THIS_YEAR = new Date().getFullYear()
export const BIRTH_YEARS = Array.from({ length: THIS_YEAR - 14 - 1950 + 1 }, (_, i) => THIS_YEAR - 14 - i)
