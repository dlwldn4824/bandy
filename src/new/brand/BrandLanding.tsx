import { useEffect } from 'react'
import Nav from './sections/Nav.tsx'
import Hero from './sections/Hero.tsx'
import PhoneTour from './sections/PhoneTour.tsx'
import Venue from './sections/Venue.tsx'
import HomeInstall from './sections/HomeInstall.tsx'
import Problem from './sections/Problem.tsx'
import LogoIntro from './sections/LogoIntro.tsx'
import { Chapter, MapConnect, Record, Steps, Tickets, Week } from './sections/Lower.tsx'
import { Outro } from './sections/Closing.tsx'
import { useReducedMotion } from './useReducedMotion.ts'
import './brand.css'

/**
 * BANDY 브랜드 랜딩 — 처음 오는 사람에게 보여 주는 페이지입니다.
 *
 * 위쪽(01~05)은 POSH(posh.vip) 구조 그대로입니다.
 *   01 로고 인트로 · 내비
 *   02 히어로 — 오른쪽 큰 제목 + 실제 포스터 띠 + 왼쪽 아래 한 단락
 *   03 지금 — 공연 한 번 잡기가 왜 이렇게 어려운지
 *   04 폰 목업 투어 — 폰 하나를 고정해 두고 앱 화면 5장이 넘어감
 *
 * 아래쪽(05~13)은 `Bandy Landing v3` 시안의 구성을 따릅니다.
 *   05 풀블리드 공연 사진 + 문장 하나
 *   06 보러 가는 쪽이라면 — 왼쪽 펼침 목록 + 오른쪽에 붙어 따라오는 화면
 *   07 다른 학교 밴드와도 — 왼쪽 동아리 목록 + 오른쪽 연결도
 *   08 같이한 기록 — 탭으로 걸러 보는 카드
 *   09 BANDY 로 치른 공연 — 실제 포스터 가로 배열
 *   10 홈 화면에 추가 — 앱을 설치하지 않고 앱처럼 여는 순서
 *   11 공연장이라면 — 상담 문의
 *   12 입장권 두 장 — 실제 발행했던 티켓 디자인 그대로
 *   13 마지막 한 줄 + 푸터
 *
 * 티켓과 포스터는 실제로 쓴 것이고, 폰 안의 화면은 지금 앱을 찍은 것입니다.
 * 앱 화면(/ui)과 라우트가 분리되어 있습니다. 예전 앱은 /old 아래입니다.
 */
export default function BrandLanding() {
  const reduced = useReducedMotion()

  /* 앱 전역 배경이 검정이라, 랜딩이 떠 있는 동안만 종이색으로 바꿉니다 */
  useEffect(() => {
    const body = document.body
    const root = document.getElementById('root')
    const prevBody = body.style.backgroundColor
    const prevRoot = root?.style.backgroundColor
    body.style.backgroundColor = '#ffffff'
    if (root) root.style.backgroundColor = '#ffffff'
    return () => {
      body.style.backgroundColor = prevBody
      if (root) root.style.backgroundColor = prevRoot ?? ''
    }
  }, [])

  return (
    <main className="bandy">
      <LogoIntro reduced={reduced} />
      <Nav />
      <Hero />
      <Problem />
      <PhoneTour />

      <Chapter />
      <Steps />
      <MapConnect />
      <Record />
      <Week />
      <HomeInstall />
      <Venue />
      <Tickets />
      <Outro />
    </main>
  )
}
