/**
 * 전화번호 칸.
 *
 * 하이픈을 쳐 달라고 하지 않습니다. 숫자만 쳐도 칸이 알아서
 * `010-1234-5678` 로 끊어 보여 주고, 하이픈이나 띄어쓰기를 섞어 쳐도
 * 같은 결과가 됩니다. 서버는 어차피 숫자만 봅니다.
 */

/** 숫자만, 열한 자리까지 */
export function phoneDigits(raw: string): string {
  return String(raw ?? '').replace(/\D/g, '').slice(0, 11)
}

/**
 * 치는 동안 끊어 보여 줍니다.
 *
 * 010 은 늘 3-4-4 로 끊습니다. 열 자리에서 3-3-4 로 보였다가 열한 번째에
 * 3-4-4 로 바뀌면, 치는 도중에 하이픈이 옮겨 다닙니다. 011 · 016 같은 옛
 * 번호는 열 자리일 때만 3-3-4 입니다.
 */
export function formatPhone(raw: string): string {
  const d = phoneDigits(raw)
  if (d.length < 4) return d
  if (d.length === 10 && !d.startsWith('010')) {
    return `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}`
  }
  if (d.length < 8) return `${d.slice(0, 3)}-${d.slice(3)}`
  return `${d.slice(0, 3)}-${d.slice(3, 7)}-${d.slice(7)}`
}

