/**
 * 카카오 로그인 — 인가 코드를 토큰으로 바꾸고 프로필만 돌려줍니다.
 *
 * 브라우저만으로는 끝낼 수 없는 단계입니다. 토큰 요청에는 REST API 키와
 * 클라이언트 시크릿이 필요한데, 둘 다 브라우저에 두면 안 되기 때문입니다.
 * 그래서 이 함수가 대신 받아 오고, 액세스 토큰은 서버 밖으로 내보내지 않습니다.
 *
 * 필요한 환경 변수 (Vercel > Settings > Environment Variables):
 *   KAKAO_REST_API_KEY   앱 > 플랫폼 키 > REST API 키
 *   KAKAO_CLIENT_SECRET  앱 > 플랫폼 키 > REST API 키 > 클라이언트 시크릿 >
 *                        카카오 로그인 (비즈니스 인증 쪽 아님 — 그건 본인확인 상품)
 *                        (새 키는 켜진 채로 만들어집니다 — 켜져 있으면 필수)
 */

import { issueSessionToken } from './sessionToken.js'
import { getAdminDb } from './firebaseAdmin.js'
import { touchUser } from './userRecord.js'

const TOKEN_URL = 'https://kauth.kakao.com/oauth/token'
const ME_URL = 'https://kapi.kakao.com/v2/user/me'

/** 우리 쪽 주소로만 코드를 바꿔 줍니다 — 남의 redirect_uri 를 대신 처리하지 않게 */
function allowedRedirect(req, redirectUri) {
  if (typeof redirectUri !== 'string') return false
  if (!redirectUri.endsWith('/ui/auth/kakao')) return false
  const host = req.headers['x-forwarded-host'] || req.headers.host
  if (!host) return false
  const proto = req.headers['x-forwarded-proto'] || 'https'
  const origins = [`${proto}://${host}`, `http://${host}`, `https://${host}`]
  return origins.some((o) => redirectUri.startsWith(`${o}/`))
}

export async function handleKakaoAuthRequest(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res.status(405).json({ ok: false, error: 'method_not_allowed' })
  }

  const restKey = process.env.KAKAO_REST_API_KEY
  if (!restKey) {
    // 아직 키를 넣지 않았으면 화면이 목 로그인으로 돌아가게 알려 줍니다
    return res.status(503).json({ ok: false, error: 'kakao_not_configured' })
  }

  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {}
  const { code, redirectUri } = body
  if (!code) return res.status(400).json({ ok: false, error: 'code_required' })
  if (!allowedRedirect(req, redirectUri)) {
    return res.status(400).json({ ok: false, error: 'redirect_uri_not_allowed' })
  }

  try {
    const form = new URLSearchParams({
      grant_type: 'authorization_code',
      client_id: restKey,
      redirect_uri: redirectUri,
      code,
    })
    // 클라이언트 시크릿이 [ON] 이면 필수입니다
    if (process.env.KAKAO_CLIENT_SECRET) {
      form.set('client_secret', process.env.KAKAO_CLIENT_SECRET)
    }

    const tokenRes = await fetch(TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=utf-8' },
      body: form,
    })
    const token = await tokenRes.json()
    if (!tokenRes.ok || !token.access_token) {
      return res.status(502).json({
        ok: false,
        error: 'token_failed',
        detail: token.error_description || token.error || null,
      })
    }

    const meRes = await fetch(ME_URL, {
      headers: { Authorization: `Bearer ${token.access_token}` },
    })
    const me = await meRes.json()
    if (!meRes.ok || !me.id) {
      return res.status(502).json({ ok: false, error: 'profile_failed' })
    }

    // 지금 쓰는 경로는 kakao_account.profile 쪽입니다 (properties.* 는 예전 경로)
    const profile = me.kakao_account?.profile ?? {}
    const nickname = profile.nickname || me.properties?.nickname || '밴디 사용자'

    // 액세스 토큰은 일부러 돌려주지 않습니다 — 브라우저에 있을 이유가 없습니다.
    //
    // 대신 **밴디가 서명한** 쪽지를 하나 내줍니다. 이게 없으면 가입 신청을
    // 서버에 보낼 때 「나는 누구다」 를 몸통에 적는 셈이 되고, 그러면 남의
    // id 를 적어 자기 신청을 자기가 승인할 수 있습니다 (sessionToken.js).
    // 비밀값이 없는 환경에서는 null 이 나가고, 그때는 예전처럼 기기 안에서만
    // 돕니다 — 로그인 자체가 막히지는 않습니다.
    const id = `kakao_${me.id}`
    const profileImage = profile.profile_image_url || me.properties?.profile_image || ''

    /*
      저장된 줄을 읽어서 돌려줍니다.

      안 읽고 카카오가 준 것만 돌려주고 있었습니다. 그래서 두 가지가
      깨졌습니다.

      하나, 이름이 늘 「밴디 사용자」 였습니다. 동의 범위에 따라 카카오가
      이름을 안 주는데, 그 자리의 기본값이 그 글자입니다. 마이에서 고쳐
      적어도 다음 로그인에 다시 그 글자가 됐습니다.

      둘, **로그아웃하고 다시 들어오면 가입 화면이 또 떴습니다.** 화면은
      `onboarded` 와 학교·학과를 보고 온보딩이 끝났는지 판단하는데
      (`auth/kakao.ts` 의 `needsOnboarding`), 응답에 그 칸이 아예 없으니
      늘 「아직 안 했다」 였습니다. 적어 둔 학교·학과를 그대로 두고
      처음부터 다시 적으라고 한 셈입니다.

      `touchUser` 는 이미 적힌 이름을 로그인이 덮지 않게 돼 있습니다.
      DB 가 안 붙는 환경에서는 예전처럼 카카오가 준 것만 돌려줍니다 —
      로그인 자체가 막히지는 않습니다.
    */
    let user = { id, provider: 'kakao', nickname, profileImage: profileImage || null }
    try {
      // 실명 · 이메일 · 휴대폰은 카카오 콘솔에서 그 동의 항목을 켰을 때만 옵니다
      const account = me.kakao_account ?? {}
      const kakao = { realName: account.name, email: account.email, phone: account.phone_number }
      const saved = await touchUser(getAdminDb(), { id, nickname, profileImage, kakao })
      user = { ...saved, id, provider: 'kakao' }
    } catch {
      // DB 가 없거나 못 붙음 — 로그인은 되게 둡니다
    }

    return res.status(200).json({ ok: true, token: issueSessionToken(id), user })
  } catch (e) {
    return res.status(502).json({ ok: false, error: 'kakao_unreachable', detail: String(e) })
  }
}
