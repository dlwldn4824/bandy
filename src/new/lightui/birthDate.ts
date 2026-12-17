/** 생년월일 검사 — 서버(bandyCore 의 birthDateProblem)와 같은 규칙입니다 */
export function birthDateProblem(value: string, now = new Date()): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!m) return 'format'
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const date = new Date(Date.UTC(y, mo - 1, d))
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) return 'format'
  const today = new Date(now.getTime() + 9 * 3600000)
  const passed = today.getUTCMonth() + 1 > mo || (today.getUTCMonth() + 1 === mo && today.getUTCDate() >= d)
  const age = today.getUTCFullYear() - y - (passed ? 0 : 1)
  if (age < 0) return 'future'
  if (age < 14) return 'under14'
  if (age > 100) return 'too_old'
  return ''
}

export const BIRTH_HINT: Record<string, string> = {
  format: '생년월일을 다시 확인해 주세요.',
  future: '생년월일을 다시 확인해 주세요.',
  under14: '만 14세 미만은 가입할 수 없습니다.',
  too_old: '생년월일을 다시 확인해 주세요.',
}
