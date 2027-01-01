/* global process */
/**
 * 공연장 주소를 좌표로.
 *
 * 공연에는 공연장 이름과 주소만 있었고 좌표가 없었습니다. 그래서 지도
 * 탭에는 실제 공연이 하나도 안 꽂혔고, 공연 화면의 길찾기는 좌표 자리에
 * 서울시청을 넣어 보내고 있었습니다. 그 길찾기를 누른 관객은 시청 앞에
 * 서게 됩니다.
 *
 * 카카오 로그인에 쓰는 REST 키로 카카오 주소 검색을 부릅니다. 키가
 * 없거나, 그 앱에 지도·로컬이 꺼져 있거나, 주소를 못 찾으면 `null` 입니다.
 * 못 찾았을 때 근처 아무 데나 꽂지 않습니다. 핀이 없는 것보다 틀린 데
 * 꽂힌 쪽이 나쁩니다.
 *
 * 공연장 **이름만** 으로는 찾지 않습니다. 같은 이름의 가게가 다른 동네에
 * 있으면 거기에 꽂힙니다. 이름으로 찾은 장소는 **주소(길 이름 + 건물 번호)까지
 * 같을 때만** 받습니다(`pickPlace`). 주소만으로는 건물 한가운데나 길 위에 찍혀서,
 * 이름과 주소가 함께 맞는 장소가 있으면 그 자리와 그 장소 번호를 씁니다.
 *
 * 정확한 자리를 못 구하면 길이나 구까지만 물어 **대략 위치** 를 따로 둡니다
 * (`geocodeRough`). 지도 탭에 공연이 보이게 하려는 것이고, 길찾기와 공연
 * 화면의 지도에는 쓰지 않습니다. 수백 미터에서 몇 킬로미터까지 어긋납니다.
 */

const KAKAO_ADDRESS_URL = 'https://dapi.kakao.com/v2/local/search/address.json'
const KAKAO_KEYWORD_URL = 'https://dapi.kakao.com/v2/local/search/keyword.json'
const OSM_SEARCH_URL = 'https://nominatim.openstreetmap.org/search'
const TIMEOUT_MS = 2500

/** 나라 밖 좌표는 받지 않습니다. 0,0 이나 위도·경도를 바꿔 적은 값이 걸립니다 */
export function inKorea(lat, lng) {
  return (
    Number.isFinite(lat) && Number.isFinite(lng) &&
    lat >= 33 && lat <= 39 && lng >= 124 && lng <= 132
  )
}

/** 보낸 값에서 좌표를 읽습니다. 둘 다 맞아야 좌표입니다 */
export function readCoords(latRaw, lngRaw) {
  if (latRaw === undefined || latRaw === null || latRaw === '') return null
  if (lngRaw === undefined || lngRaw === null || lngRaw === '') return null
  const lat = Number(latRaw)
  const lng = Number(lngRaw)
  if (!inKorea(lat, lng)) return null
  return { lat: Math.round(lat * 1e6) / 1e6, lng: Math.round(lng * 1e6) / 1e6 }
}

/**
 * 주소 검색은 건물까지만 압니다. 「지하1층」 「3층」 「B1」 「201호」 나
 * 괄호 안의 동 이름이 붙어 있으면 못 찾아서, 뗀 것도 한 번 더 물어봅니다.
 * 층 없이 「지하」 만 적은 주소(「연세로5길 26-17 지하」)도 같습니다.
 */
export function addressCandidates(address) {
  const full = String(address || '').replace(/\s+/g, ' ').trim()
  if (!full) return []
  const bare = full
    .replace(/\([^)]*\)/g, ' ')
    .replace(/(지하\s*\d+\s*층|지상\s*\d+\s*층|\bB\d+\b|\d+\s*층|\d+\s*호)/gi, ' ')
    // 낱말로 떨어져 있을 때만 — 「지하철로」 같은 길 이름은 건드리지 않습니다
    .replace(/(^|\s)(반?지하|지상)(?=\s|$)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return bare && bare !== full ? [full, bare] : [full]
}

async function getJson(url, headers, who) {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS)
  try {
    const res = await fetch(url, { headers, signal: ctrl.signal })
    if (!res.ok) {
      // 못 찾은 까닭이 어디에도 안 남아서, 키가 막힌 것인지 주소가 틀린 것인지 알 수 없었습니다
      console.warn(`[geocode] ${who} 주소 검색 실패`, res.status)
      return null
    }
    return await res.json()
  } catch (err) {
    console.warn(`[geocode] ${who} 주소 검색 실패`, err?.name)
    return null
  } finally {
    clearTimeout(timer)
  }
}

async function ask(query, key) {
  const data = await getJson(`${KAKAO_ADDRESS_URL}?size=1&query=${encodeURIComponent(query)}`, { Authorization: `KakaoAK ${key}` }, '카카오')
  const hit = Array.isArray(data?.documents) ? data.documents[0] : null
  return hit ? readCoords(hit.y, hit.x) : null
}

/**
 * 대략 위치를 물어볼 말. 건물 번호부터 뒤를 떼어 길(또는 동)까지, 그다음 구까지.
 * 「서울 중랑구 동일로 711」 → 「서울 중랑구 동일로」, 「서울 중랑구」
 */
export function roughCandidates(address) {
  const words = (addressCandidates(address).at(-1) || '').split(' ').filter(Boolean)
  const cut = words.findIndex((w, i) => i > 0 && /^\d/.test(w))
  const road = cut === -1 ? words : words.slice(0, cut)
  if (road.length < 2) return []
  return road.length === 2 ? [road.join(' ')] : [road.join(' '), road.slice(0, -1).join(' ')]
}

/** 정확한 자리를 못 구한 공연의 대략 위치. 오픈스트리트맵에 길 · 구 이름으로 묻습니다 */
export async function geocodeRough(address) {
  // 카카오 키가 없는 자리(시험 · 로컬)에서는 바깥에 묻지 않습니다
  if (!process.env.KAKAO_REST_API_KEY) return null
  for (const q of roughCandidates(address)) {
    const data = await getJson(
      `${OSM_SEARCH_URL}?format=jsonv2&limit=1&countrycodes=kr&q=${encodeURIComponent(q)}`,
      // 오픈스트리트맵은 누가 묻는지 밝힌 요청만 받습니다
      { 'User-Agent': 'bandy (www.hibandy.com)', 'Accept-Language': 'ko' },
      '오픈스트리트맵',
    )
    const hit = Array.isArray(data) ? data[0] : null
    const found = hit ? readCoords(hit.lat, hit.lon) : null
    if (found) return found
  }
  return null
}

/** 이름을 견줄 때 띄어쓰기 · 기호 · 대소문자는 보지 않습니다 */
const squash = (s) => String(s || '').toLowerCase().replace(/[^0-9a-z가-힣]/g, '')

/** 주소에서 「길(동) 이름 + 건물 번호」 만 — 「서울 서대문구 연세로5길 26-17 지하」 → 「연세로5길 26-17」 */
export function roadKey(address) {
  const words = (addressCandidates(address).at(-1) || '').split(' ')
  const at = words.findIndex((w, i) => i > 0 && /^\d+(-\d+)?$/.test(w))
  return at > 0 ? `${squash(words[at - 1])} ${words[at]}` : ''
}

/** `a` 의 글자가 `b` 안에 차례대로 다 있는가 — 「긱하우스」 는 「긱라이브하우스」 안에 있습니다 */
const within = (a, b) => {
  let i = 0
  for (const ch of b) if (ch === a[i]) i++
  return i === a.length
}

/**
 * 이름이 같은 곳을 가리키는가. 한쪽이 다른 쪽을 품거나(「긱하우스」 ↔ 「긱하우스 신촌점」),
 * 첫 글자가 같고 글자가 차례대로 들어 있으면 같은 곳으로 봅니다. 사람들은 가게 이름을
 * 줄여 부릅니다 — 실제로 「긱하우스」 의 등록 이름은 「긱라이브하우스」 였습니다.
 * 주소가 같은 곳끼리만 견주니, 틀려도 같은 건물의 다른 가게입니다.
 */
function sameName(want, got) {
  if (got.includes(want) || want.includes(got)) return true
  const [short, long] = want.length <= got.length ? [want, got] : [got, want]
  return short.length >= 3 && short[0] === long[0] && within(short, long)
}

/**
 * 이름으로 찾은 장소들 가운데 **이름도 주소도 맞는 것**. 없으면 `null` 입니다.
 */
export function pickPlace(docs, name, address) {
  const want = squash(name)
  const key = roadKey(address)
  if (want.length < 2 || !key) return null
  return (
    docs.find((d) => {
      const got = squash(d?.place_name)
      if (got.length < 2 || !sameName(want, got)) return false
      return [d.road_address_name, d.address_name].some((a) => roadKey(a) === key)
    }) || null
  )
}

async function findPlace(name, address, near, key) {
  const q = String(name || '').replace(/\s+/g, ' ').trim()
  if (q.length < 2 || !roadKey(address)) return null
  // 주소의 자리를 알면 그 둘레에서 찾습니다. 같은 이름이 전국에 많아도 가까운 것부터 옵니다
  const around = near ? `&x=${near.lng}&y=${near.lat}&radius=500&sort=distance` : ''
  const data = await getJson(`${KAKAO_KEYWORD_URL}?size=15&query=${encodeURIComponent(q)}${around}`, { Authorization: `KakaoAK ${key}` }, '카카오 장소')
  const hit = pickPlace(Array.isArray(data?.documents) ? data.documents : [], q, address)
  const coords = hit ? readCoords(hit.y, hit.x) : null
  // 등록된 이름도 같이 돌려줍니다 — 줄여 적은 이름으로는 다른 지도 앱이 못 찾습니다
  return coords
    ? { ...coords, placeId: /^\d+$/.test(String(hit.id)) ? String(hit.id) : '', placeName: String(hit.place_name || '').slice(0, 80) }
    : null
}

/**
 * 공연장을 이름과 주소로 찾습니다. `{ lat, lng, placeId, placeName }` — 이름까지 맞는 장소를
 * 찾았으면 그 자리와 카카오 장소 번호 · 등록된 이름, 주소만 찾았으면 건물 자리에 둘은 빈 값입니다.
 */
export async function geocodeVenue(name, address) {
  const key = process.env.KAKAO_REST_API_KEY
  if (!key) return null
  const at = await geocodeAddress(address)
  const place = await findPlace(name, address, at, key)
  return place || (at ? { ...at, placeId: '', placeName: '' } : null)
}

export async function geocodeAddress(address) {
  const key = process.env.KAKAO_REST_API_KEY
  if (!key) return null
  for (const q of addressCandidates(address)) {
    const found = await ask(q, key)
    if (found) return found
  }
  return null
}
