/**
 * 동아리 찾기 — 적은 말이 이 동아리를 가리키는가.
 *
 * 이름에 적은 글자가 그대로 들어 있을 때만 찾아 줬습니다. 그래서 「Melodic」 은
 * 「멜로딕」 으로도, 「광운대」 로도, 「밴드」 로도 안 나왔습니다. 부원은 동아리
 * 이름을 한글로 부르고, 학교는 줄여서 적습니다.
 *
 * 띄어 쓴 토막마다 아래 가운데 하나에 맞으면 찾은 것으로 칩니다.
 *  - 이름 · 참여 코드에 그대로 들어 있다
 *  - 학교 · 지역에 들어 있다 (「광운대」 ⊂ 「광운대학교」)
 *  - 갈래를 가리키는 말이다 (「밴드」)
 *  - 소개 한 줄 · 태그에 들어 있다
 *  - 한글로 적은 소리가 영문 이름과 같다 (「멜로딕」 ↔ 「Melodic」, 거꾸로도)
 */

export interface Matchable {
  name: string
  code?: string
  school?: string | null
  area?: string
  category?: string
  /** 소개 한 줄 · 태그를 이어 둔 것 */
  words?: string
}

const flat = (v: string) => v.replace(/\s+/g, '').toLowerCase()

const CATEGORY_WORDS: Record<string, string[]> = {
  band: ['밴드', '밴드부', '밴드동아리', 'band'],
  dance: ['댄스', '춤', 'dance'],
  acappella: ['아카펠라', 'acappella'],
  theater: ['연극', '뮤지컬'],
  film: ['영화', '영상'],
  art: ['미술', '디자인'],
  photo: ['사진'],
  it: ['개발'],
}

/**
 * 갈래를 고르지 않은 동아리(`etc` · 빈 값)는 밴드로 봅니다. 밴디는 밴드 동아리가
 * 들어오는 곳이고, 지금 등록된 동아리는 모두 갈래를 고르지 않았습니다 — 그대로
 * 두면 「밴드」 로 찾았을 때 한 곳도 안 나옵니다.
 */
function categoryHit(category: string | undefined, q: string): boolean {
  const key = !category || category === 'etc' ? 'band' : category
  return (CATEGORY_WORDS[key] ?? []).some((w) => w.startsWith(q) && q.length >= 2)
}

/* ── 소리로 맞추기 ─────────────────────────────── */

const LEAD = ['k', 'k', 'n', 't', 't', 'l', 'm', 'p', 'p', 's', 's', '', 'j', 'j', 'j', 'k', 't', 'p', 'h']
// 받침 — 소리 나는 대로. 겹받침은 앞의 것만 봅니다
const TAIL = [
  '', 'k', 'k', 'k', 'n', 'n', 'n', 't', 'l', 'l', 'l', 'l', 'l', 'l', 'l', 'l',
  'm', 'p', 'p', 't', 't', 'nk', 't', 't', 'k', 't', 'p', 't',
]

const hasHangul = (v: string) => /[가-힣]/.test(v)
const hasLatin = (v: string) => /[a-z]/i.test(v)

/**
 * 닿소리 뼈대. 홀소리는 버립니다 — 외래어의 홀소리는 적는 사람마다 다릅니다
 * (「멜로딕 · 멜러딕」). 거센소리 · 된소리 · 예사소리도 하나로 봅니다.
 */
function bones(v: string): string {
  let out = ''
  const s = v.toLowerCase()
  for (let i = 0; i < s.length; i += 1) {
    const ch = s[i]
    const code = ch.charCodeAt(0)
    if (code >= 0xac00 && code <= 0xd7a3) {
      const n = code - 0xac00
      out += LEAD[Math.floor(n / 588)] + TAIL[n % 28]
      continue
    }
    const next = s[i + 1] ?? ''
    if (ch === 'c') {
      if (next === 'h') { out += 'j'; i += 1 }
      else out += 'eiy'.includes(next) && next ? 's' : 'k'
    } else if (ch === 'p' && next === 'h') { out += 'p'; i += 1 }
    else if (ch === 's' && next === 'h') { out += 's'; i += 1 }
    else if (ch === 't' && next === 'h') { out += 's'; i += 1 }
    else if (ch === 'x') out += 'ks'
    else if ('gkq'.includes(ch)) out += 'k'
    else if ('dt'.includes(ch)) out += 't'
    else if ('bpfv'.includes(ch)) out += 'p'
    else if ('jz'.includes(ch)) out += 'j'
    else if ('lr'.includes(ch)) out += 'l'
    else if ('smnh'.includes(ch)) out += ch
    // 홀소리 · w · y · 숫자 · 기호는 버립니다
  }
  // 같은 소리가 이어지면 하나로 (「멜로」 의 ㄹㄹ)
  return out.replace(/(.)\1+/g, '$1')
}

/** 한쪽은 한글, 한쪽은 영문일 때만 소리로 봅니다 — 같은 글자끼리는 글자로 충분합니다 */
function soundsLike(name: string, q: string): boolean {
  const cross = (hasHangul(q) && hasLatin(name)) || (hasLatin(q) && hasHangul(name))
  if (!cross) return false
  const a = bones(name)
  const b = bones(q)
  if (b.length < 2) return false
  // 뼈대가 짧으면 통째로 같을 때만 — 두 글자 뼈대는 아무 데나 들어 있습니다
  return b.length >= 3 ? a.includes(b) : a === b
}

function tokenHit(club: Matchable, raw: string): boolean {
  const q = flat(raw)
  if (!q) return true
  if (flat(club.name).includes(q)) return true
  if (club.code && flat(club.code).includes(q)) return true
  if (club.school && flat(club.school).includes(q)) return true
  if (club.area && flat(club.area).includes(q)) return true
  if (club.words && flat(club.words).includes(q)) return true
  if (categoryHit(club.category, q)) return true
  return soundsLike(club.name, raw)
}

/** 띄어 쓴 토막이 모두 맞아야 합니다 — 「광운대 멜로딕」 */
export function clubMatches(club: Matchable, query: string): boolean {
  const tokens = query.trim().split(/\s+/).filter(Boolean)
  if (tokens.length === 0) return true
  // 띄어쓰기 없이 이름을 적었을 수도 있습니다 (「노원 연합밴드」 ← 「노원연합」)
  if (tokenHit(club, query)) return true
  return tokens.every((t) => tokenHit(club, t))
}
