import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Phone from '../components/Phone.tsx'
import Button from '../components/Button.tsx'
import Logo from '../components/Logo.tsx'
import { P } from '../paths.ts'
import { useGoBack } from '../useGoBack.ts'
import { KakaoSignInError, signInWithKakao } from '../auth/kakao.ts'
import { peekReturn } from '../auth/returnTo.ts'
import { afterSignIn } from '../auth/afterSignIn.ts'
import { pickHasCode } from '../auth/pendingPick.ts'
import './S1Start.css'

/** S1 시작 · 로그인 — Figma 204:2 */
const S1Start = () => {
  const navigate = useNavigate()
  const goBack = useGoBack()
  /*
    전에는 이 앞에서 「동아리 운영진 / 일반 사용자」 를 먼저 고르게 했습니다.
    부원은 어느 쪽인지 몰랐고, 초대 링크를 받은 사람도 같은 것을 물어 왔습니다.
    이제 묻지 않고 로그인부터 합니다. 동아리는 로그인한 뒤에 찾습니다.
  */
  // 초대 링크를 누르고 온 사람 — 로그인하면 코드가 적힌 동아리 찾기로 이어집니다
  const invited = pickHasCode()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // 공연을 열려다 여기로 온 사람 — 왜 로그인 화면이 떴는지 말해 줍니다
  const cameForShow = peekReturn()?.startsWith('/ui/show/') === true

  // MOCK: 지금은 가짜 사용자를 돌려줍니다 (src/lightui/auth/kakao.ts)
  const kakao = async () => {
    setError(null)
    setBusy(true)
    try {
      const user = await signInWithKakao()
      goBack(afterSignIn(user))
    } catch (e) {
      setError(e instanceof KakaoSignInError ? e.message : '로그인 중 문제가 생겼습니다.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Phone>
      <div className="lui-body">
        <div className="s1">
          <div className="s1__top" />
          <div className="s1__brand">
            <Logo kind="mark" className="s1__mark" />
            <Logo kind="wordmark" className="s1__wordmark" alt="BANDY" />
            <p className="s1__lead">
              비어 있던 공연장이 무대가 되고,
              <br />
              교류한 동아리가 서로의 관객이 됩니다.
            </p>
            {/* 초대 링크로 왔는데 로그인 화면만 뜨면 잘못 온 줄 압니다 */}
            {invited && <p className="s1__side">동아리 초대를 받으셨습니다</p>}
          </div>

          <div className="s1__space" />

          <div className="s1__actions">
            {invited ? (
              <p className="s1__why">로그인하시면 초대받은 동아리의 참여 신청으로 이어집니다.</p>
            ) : (
              cameForShow && (
                <p className="s1__why">로그인하시면 공연 정보와 예매 화면이 열립니다.</p>
              )
            )}
            {/* 규칙 1 — 기본 버튼 하나, 보조는 외곽선. Figma 가 평평하게 그려 두어 flat 입니다 */}
            {/*
              이메일이 주 버튼이었습니다. 그런데 서버에 메일 설정이 아직
              없어서, 가장 크고 눈에 띄는 버튼이 막다른 길이었습니다.
              되는 쪽을 앞에 둡니다.

              이메일 길은 그대로 둡니다 — 애플 심사자는 카카오 계정이 없고,
              소셜 로그인만 두면 가이드라인 4.8 에 걸립니다.
            */}
            <Button flat onClick={kakao} disabled={busy}>
              {busy ? '카카오 연결 중…' : '카카오로 시작하기'}
            </Button>
            <Button variant="ghost" onClick={() => navigate(P.email())}>
              이메일로 시작하기
            </Button>
            {error && (
              <p className="s1__error" role="alert">
                {error}
              </p>
            )}

            {/* 로그인 전에도 공연은 둘러볼 수 있어야 합니다 */}
            <button type="button" className="s1__browse" onClick={() => navigate(P.home)}>
              로그인 없이 둘러보기
            </button>
          </div>

          <div className="s1__gap" />
          <p className="s1__terms">
            시작하면{' '}
            <button type="button" onClick={() => navigate(P.legal('terms'))}>
              이용약관
            </button>
            과{' '}
            <button type="button" onClick={() => navigate(P.legal('privacy'))}>
              개인정보 처리방침
            </button>
            에 동의하게 됩니다.
          </p>
        </div>
      </div>
    </Phone>
  )
}

export default S1Start
