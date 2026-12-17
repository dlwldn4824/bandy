import { useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import Phone from '../components/Phone.tsx'
import TopBar from '../components/TopBar.tsx'
import Button from '../components/Button.tsx'
import { P } from '../paths.ts'
import { KakaoSignInError, completeKakaoSignIn } from '../auth/kakao.ts'
import { track } from '../analytics.ts'
import { afterSignIn } from '../auth/afterSignIn.ts'
import './S1cKakaoReturn.css'

/**
 * 카카오에서 돌아오는 자리 — `/ui/auth/kakao?code=…`
 *
 * 화면이라기보다 거쳐 가는 곳입니다. 코드를 서버에 넘겨 프로필을 받고,
 * 학교·학과가 없으면 온보딩으로, 있으면 홈으로 보냅니다.
 * 실패하면 여기서 멈추고 왜 그런지 말합니다 — 조용히 시작 화면으로 되돌리지 않습니다.
 */
const S1cKakaoReturn = () => {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const [error, setError] = useState<string | null>(null)
  // React 18 개발 모드는 effect 를 두 번 돌립니다. 인가 코드는 한 번만 쓸 수 있습니다.
  const used = useRef(false)

  useEffect(() => {
    if (used.current) return
    used.current = true

    const code = params.get('code')
    const kakaoError = params.get('error')

    if (kakaoError) {
      setError(
        kakaoError === 'access_denied'
          ? '카카오 로그인을 취소했습니다.'
          : (params.get('error_description') ?? '카카오 로그인에 실패했습니다.'),
      )
      return
    }
    if (!code) {
      setError('카카오에서 받은 정보가 없습니다.')
      return
    }

    completeKakaoSignIn(code, params.get('state'))
      .then((user) => {
        track('login_done', { provider: 'kakao', firstTime: !user.onboarded })
        // 처음이면 내 정보부터, 초대 링크로 왔으면 동아리 찾기로, 공연을 열려던 사람은 그 공연으로
        navigate(afterSignIn(user), { replace: true })
      })
      .catch((e) => {
        track('login_failed', { provider: 'kakao', reason: String(e?.message || 'error').slice(0, 80) })
        setError(e instanceof KakaoSignInError ? e.message : '카카오 로그인에 실패했습니다.')
      })
  }, [navigate, params])

  return (
    <Phone>
      <TopBar title="카카오 로그인" back={P.start()} />
      <div className="lui-body">
        <div className="kret">
          {error ? (
            <>
              <p className="kret__title">로그인하지 못했습니다</p>
              <p className="kret__sub">{error}</p>
            </>
          ) : (
            <>
              <p className="kret__title">카카오에서 돌아오는 중…</p>
              <p className="kret__sub">잠깐만 기다려 주세요.</p>
            </>
          )}
        </div>
      </div>

      {error && (
        <div className="lui-bottombar">
          <Button block onClick={() => navigate(P.start(), { replace: true })}>
            다시 시도하기
          </Button>
        </div>
      )}
    </Phone>
  )
}

export default S1cKakaoReturn
