import Phone from '../components/Phone.tsx'
import TabBar from '../components/TabBar.tsx'
import TopBar from '../components/TopBar.tsx'
import SectionHeader from '../components/SectionHeader.tsx'
import ListRow from '../components/ListRow.tsx'
import Toggle from '../components/Toggle.tsx'
import { P } from '../paths.ts'
import { useRole } from '../auth/role.ts'
import { getSession } from '../auth/kakao.ts'
import PushRow from '../push/PushRow.tsx'
import { usePushPrefs } from '../push/prefs.ts'
import { notifications as n } from '../../mocks/bandyLight.ts'
import './S8Notifications.css'

/**
 * S8b 알림 수신 설정 — 마이 맨 아래 「약관과 정책」 묶음에서 들어옵니다.
 *
 * 알림 화면 아래에 「무엇을 받을지」 로 붙어 있었습니다. 받은 알림을 보러
 * 온 사람에게는 설정이 걸리적거렸고, 설정을 찾는 사람은 알림 목록 아래까지
 * 내려와야 했습니다.
 *
 * 켜고 끈 것은 기기에 남습니다.
 */
const S8bNotifySettings = () => {
  const { isManager } = useRole()
  const prefs = usePushPrefs(n.settings)
  const signedUp = getSession() !== null
  // 운영진 것은 운영진에게만. 가입 전에는 둘러보는 자리라 전부 보여 줍니다
  const rows = n.settings.filter((r) => !signedUp || r.who !== 'manager' || isManager)

  return (
    <Phone>
      <TopBar title="알림 수신 설정" fallback={P.me} />
      <div className="lui-body">
        <div className="s8">
          {/* 「받을 수 있는지」 와 「무엇을 받을지」 는 다른 이야기라 카드를
              나눕니다. 아직 못 켜는 동안에는 PushRow 가 통째로 안 나옵니다 */}
          <PushRow />

          <div className="s8__gap-26" />
          <SectionHeader title="수신 항목" />
          <div className="lui-card s8__list">
            {rows.map((row) => (
              <ListRow
                key={row.id}
                title={row.title}
                sub={row.sub}
                slot={
                  <Toggle
                    on={prefs.isOn(row.id)}
                    label={row.title}
                    onChange={(next) => prefs.set(row.id, next)}
                  />
                }
              />
            ))}
          </div>
          <div className="s8__gap-26" />
        </div>
      </div>
      <TabBar active="my" />
    </Phone>
  )
}

export default S8bNotifySettings
