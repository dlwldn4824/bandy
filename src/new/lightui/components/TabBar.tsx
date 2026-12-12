import { Link } from 'react-router-dom'
import Icon from './Icon.tsx'
import { P } from '../paths.ts'
import { useMembership } from '../auth/membership.ts'

/** 규칙 4 — solid 아이콘 26px + 라벨 11px. 탭은 다섯, 운영진에게는 여섯 */
export type TabKey = 'home' | 'noti' | 'ticket' | 'club' | 'my' | 'ops'

/**
 * 지도는 탭에서 내렸습니다 — 목록·지도·달력은 같은 공연을 보는 세 방식이라
 * 「둘러보기」 안의 보기 전환으로 접었습니다. 그 자리를 알림이 받습니다.
 * 새 공연과 입금 기한은 놓치면 자리가 날아가는 것이라 한 번에 닿아야 합니다.
 */
const TABS: { key: TabKey; label: string; to: string }[] = [
  { key: 'home', label: '둘러보기', to: P.home },
  { key: 'club', label: '동아리', to: P.clubs },
  { key: 'ticket', label: '내 티켓', to: P.tickets },
  { key: 'noti', label: '알림', to: P.notifications },
  { key: 'my', label: '마이', to: P.me },
]

/**
 * 운영 — 동아리를 운영하는 사람에게만 있는 탭. 동아리 탭 바로 옆, 셋째 자리입니다.
 *
 * 입금 확인 · 입장 · 부원 · 교류는 마이 안에 있었습니다. 운영진이 제일 자주
 * 여는 화면인데 마이를 거쳐야 했고, 교류는 동아리 탭과 마이에 나뉘어
 * 있었습니다. 운영진이 아닌 사람의 탭은 그대로 다섯입니다.
 */
const OPS = { key: 'ops' as TabKey, label: '운영', to: P.console }

const TabBar = ({ active }: { active: TabKey }) => {
  const { membership, memberships, switchMembership } = useMembership()
  /*
    운영하는 동아리가 하나라도 있으면 탭이 섭니다. 지금 보고 있는 동아리로만
    따지면, 부원으로 든 동아리를 보는 동안 탭이 사라졌다 나타났다 합니다.
  */
  const runs = memberships.filter((m) => m.role === 'manager')
  const tabs = runs.length > 0 ? [...TABS.slice(0, 2), OPS, ...TABS.slice(2)] : TABS
  // 운영 화면인데 탭이 없는 사람(부원이 주소로 들어온 때)에게는 마이를 켭니다
  const lit: TabKey = active === 'ops' && runs.length === 0 ? 'my' : active

  return (
    <nav className="lui-tabbar">
      {tabs.map((tab) => {
        const on = tab.key === lit
        return (
          <Link
            key={tab.key}
            to={tab.to}
            className={`lui-tabbar__item${on ? ' lui-tabbar__item--on' : ''}`}
            aria-current={on ? 'page' : undefined}
            onClick={
              tab.key === 'ops'
                ? () => {
                    // 운영 화면은 「보고 있는 동아리」 를 봅니다. 부원으로 든
                    // 동아리를 보던 중이면 운영하는 동아리로 맞춰 들어갑니다.
                    if (membership?.role !== 'manager') switchMembership(runs[0].clubId)
                  }
                : undefined
            }
          >
            <Icon name={`tab-${tab.key}`} size={26} />
            <span className="lui-tabbar__label">{tab.label}</span>
          </Link>
        )
      })}
    </nav>
  )
}

export default TabBar
