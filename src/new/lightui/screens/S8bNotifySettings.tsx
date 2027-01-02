import Phone from '../components/Phone.tsx'
import TabBar from '../components/TabBar.tsx'
import TopBar from '../components/TopBar.tsx'
import { P } from '../paths.ts'
import PushRow from '../push/PushRow.tsx'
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
  return (
    <Phone>
      <TopBar title="알림 수신 설정" fallback={P.me} />
      <div className="lui-body">
        <div className="s8">
          {/* 「받을 수 있는지」 와 「무엇을 받을지」 는 다른 이야기라 카드를
              나눕니다. 아직 못 켜는 동안에는 PushRow 가 통째로 안 나옵니다 */}
          <PushRow />

          {/* 「수신 항목」 스위치 셋(예매 공연 · 교류 제안 · 주변 공연)이 여기 있었습니다. 기기에만
              적히고 서버는 읽지 않아서, 꺼도 알림이 오고 켜도 안 오는 알림이 있었습니다. 종류별로
              고를 수 있게 서버가 받게 되면 다시 둡니다. */}
          <div className="s8__gap-26" />
        </div>
      </div>
      <TabBar active="my" />
    </Phone>
  )
}

export default S8bNotifySettings
