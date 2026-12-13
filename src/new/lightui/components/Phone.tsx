import PullToRefresh from '../install/PullToRefresh.tsx'
import { ReactNode, useEffect } from 'react'
import { applyTheme, useTheme } from '../theme.ts'
import { DEMO_IS_LOUD } from '../demo.ts'
import '../styles/base.css'
import '../styles/desktop.css'

/**
 * Figma 프레임 한 장에 대응하는 셸 — 폭 420px.
 *
 * 예전에는 여기서 「9:41 LTE ▮」 상태바를 그렸습니다. Figma 프레임마다 있던 것이라
 * 그대로 옮겼는데, 실제로 도는 앱에서는 거짓말입니다. 시각도 전파도 가짜였고,
 * 기기의 진짜 상태바 아래에 하나가 더 붙는 꼴이었습니다. 그래서 뺐습니다 —
 * 상태바는 OS 가 그립니다. 화면 안에 보이는 시각(입장 18:42 같은 것)은 데이터라 그대로입니다.
 */

interface PhoneProps {
  children: ReactNode
  className?: string
}

const Phone = ({ children, className }: PhoneProps) => {
  // 시스템 설정이 바뀌면 다시 그리도록 구독만 해 둡니다
  useTheme()

  // 기존 앱은 body 가 검정입니다. 라이트 UI 가 떠 있는 동안만 테마 바탕으로 바꿉니다.
  useEffect(() => {
    // html 에도 붙입니다 — 화면이 끝에서 튕길 때 보이는 바탕은 html 것입니다
    document.documentElement.classList.add('lui-page')
    document.body.classList.add('lui-page')
    applyTheme()
    return () => {
      document.documentElement.classList.remove('lui-page')
      document.body.classList.remove('lui-page')
    }
  }, [])

  return (
    <div className={`lui${className ? ` ${className}` : ''}`}>
      <PullToRefresh />
      {/* 배포된 곳에서 ?demo=1 로 켜 둔 동안에는 그렇다고 적습니다.
          적어 두지 않으면, 보여 주려고 켠 것을 보고 「공연이 42건이나
          올라와 있네」 라고 읽습니다. */}
      {/* 얇은 회색 한 줄이었습니다. 그래서 켜 놓은 걸 모르고 「목 데이터가
          다시 살아났다」 고 읽었습니다. 켜져 있는 동안은 눈에 걸려야 합니다. */}
      {DEMO_IS_LOUD && (
        <div className="lui-demobar">
          <span className="lui-demobar__dot" aria-hidden />
          <span className="lui-demobar__text">
            <b>데모</b> — 보이는 공연·동아리·숫자는 실제 데이터가 아닙니다
          </span>
          <a className="lui-demobar__off" href="?demo=0">
            끄기
          </a>
        </div>
      )}
      {children}
    </div>
  )
}

export default Phone
