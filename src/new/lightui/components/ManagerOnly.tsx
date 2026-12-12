import { ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import Phone from './Phone.tsx'
import TopBar from './TopBar.tsx'
import Button from './Button.tsx'
import { MANAGER_ONLY, useRole } from '../auth/role.ts'
import { topicParticle } from '../korean.ts'
import { useGoBack } from '../useGoBack.ts'
import { P } from '../paths.ts'

/**
 * 동아리 운영진만 들어올 수 있는 화면을 감쌉니다.
 *
 * 한동안 「무엇이 필요한가」 를 물었습니다 — 동아리 운영진이냐, 등록된
 * 공연장이냐. 공연장이라는 사람 종류가 없어지면서 물을 것이 하나만
 * 남았습니다. 그래서 묻던 자리(`AllowedOnly`)를 지우고 이 파일로
 * 합쳤습니다. 들어올 수 있는 사람은 **동아리 운영진** 하나입니다.
 */
const ManagerOnly = ({
  title,
  what,
  children,
}: {
  title: string
  /** 「…은 동아리 운영진만 할 수 있어요」 */
  what: string
  children: ReactNode
}) => {
  const { isManager } = useRole()
  const navigate = useNavigate()
  const goBack = useGoBack()

  if (isManager) return <>{children}</>

  return (
    <Phone>
      <TopBar title={title} />
      <div className="lui-body">
        <div className="lui-gate">
          <p className="lui-gate__title">{MANAGER_ONLY}</p>
          <p className="lui-gate__sub">
            {what}
            {topicParticle(what)} 동아리 운영진만 할 수 있습니다. 필요하면 운영진에게 권한을 받아
            주세요.
          </p>
          {/* 막아 두기만 하면 주최자 화면을 아무도 못 봅니다 — 가는 길을 둡니다 */}
          <button type="button" className="lui-gate__switch" onClick={() => navigate(P.me)}>
            마이에서 권한 바꾸기
          </button>
        </div>
      </div>

      {/* 다른 화면과 같은 자리에 같은 모양으로 — 가운데 떠 있는 작은 버튼은 어색합니다 */}
      <div className="lui-bottombar">
        <Button block onClick={() => goBack()}>
          돌아가기
        </Button>
      </div>
    </Phone>
  )
}

export default ManagerOnly
