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
 * 공연장 **이름** 으로는 찾지 않습니다. 같은 이름의 가게가 다른 동네에
 * 있으면 거기에 꽂힙니다.
 */

const KAKAO_ADDRESS_URL = 'https://dapi.kakao.com/v2/local/search/address.json'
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
 */
export function addressCandidates(address) {
  const full = String(address || '').replace(/\s+/g, ' ').trim()
  if (!full) return []
  const bare = full
    .replace(/\([^)]*\)/g, ' ')
    .replace(/(지하\s*\d+\s*층|지상\s*\d+\s*층|\bB\d+\b|\d+\s*층|\d+\s*호)/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return bare && bare !== full ? [full, bare] : [full]
}

async function ask(query, key) {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS)
  try {
    const res = await fetch(`${KAKAO_ADDRESS_URL}?size=1&query=${encodeURIComponent(query)}`, {
      headers: { Authorization: `KakaoAK ${key}` },
      signal: ctrl.signal,
    })
    if (!res.ok) {
      // 못 찾은 까닭이 어디에도 안 남아서, 키가 막힌 것인지 주소가 틀린 것인지 알 수 없었습니다
      console.warn('[geocode] 카카오 주소 검색 실패', res.status)
      return null
    }
    const data = await res.json()
    const hit = Array.isArray(data?.documents) ? data.documents[0] : null
    if (!hit) return null
    return readCoords(hit.y, hit.x)
  } catch (err) {
    console.warn('[geocode] 카카오 주소 검색 실패', err?.name)
    return null
  } finally {
    clearTimeout(timer)
  }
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
