import { ReactNode } from 'react'
import Icon from './Icon.tsx'
import { useGoBack } from '../useGoBack.ts'

/**
 * 가운데 제목 상단 바 — Figma D2 184:10 / D3 185:10 / D4 186:10
 * 규칙 3 — 사진 위가 아니라서 원형 배경 없이 아이콘만 둡니다.
 */
const TopBar = ({
  title,
  back = true,
  fallback,
  right,
}: {
  title: string
  /**
   * 주소를 주면 **언제나 그곳으로** 갑니다. 예매를 마친 뒤의 입금 안내처럼,
   * 바로 앞 화면(적던 양식)으로 돌아가면 안 되는 자리에서만 씁니다.
   */
  back?: boolean | string
  /**
   * 들어온 화면으로 돌아가되, 주소로 바로 열어 돌아갈 데가 없을 때 갈 곳.
   *
   * 전에는 대부분의 화면이 `back` 에 주소를 줬습니다. 그래서 홈에서 「입금
   * 관리」 로 들어가도 뒤로를 누르면 운영 화면이 나왔습니다 — 온 길이 아니라
   * 정해 둔 곳으로 튀었습니다.
   */
  fallback?: string
  right?: ReactNode
}) => {
  const goBack = useGoBack(fallback)
  return (
    <div className="lui-topbar">
      {/* back={false} 일 때 버튼을 두면 아이콘만 없는 투명한 버튼이 남습니다 */}
      {back === false ? (
        <span className="lui-topbar__side" />
      ) : (
        <button
          type="button"
          className="lui-topbar__side"
          onClick={() => goBack(typeof back === 'string' ? back : undefined)}
          aria-label="뒤로"
        >
          <Icon name="chevron-left" size={20} />
        </button>
      )}
      <p className="lui-topbar__title">{title}</p>
      <div className="lui-topbar__side">{right}</div>
    </div>
  )
}

export default TopBar
