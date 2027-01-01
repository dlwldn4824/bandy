import { useEffect, useState } from 'react'
import { enablePush, readPushState, type PushState } from './push.ts'
import { hasAuthToken } from '../auth/bandyApi.ts'
import AddToHome from '../install/AddToHome.tsx'
import '../auth/OtherClubJoins.css'

/**
 * 티켓 화면의 「입금이 확인되면 알림 받기」 — 「입금했습니다」 를 누른 바로 뒤에만 보입니다.
 *
 * 홈 맨 위와 티켓 아래에서 「홈 화면에 추가」 를 물었더니 안내를 본 94대 가운데 누른
 * 기기가 1대였습니다. 얻는 것이 막연했고, 관객은 홈을 거치지 않습니다. 입금을 알린
 * 사람은 확인됐는지 보려고 티켓을 몇 번이고 다시 엽니다 — 알림이 쓸모 있는 때가
 * 바로 여기라서 이 자리에서 묻습니다(서버는 확인되면 `pushPaid` 로 보냅니다).
 *
 * 알림을 바로 켤 수 있는 기기(안드로이드 크롬 등)는 누르면 그 자리에서 켜집니다.
 * 못 켜는 기기(아이폰 Safari, 카카오톡 · 인스타그램 안)는 홈 화면 추가 안내로 갑니다.
 */
const PaidPushAsk = () => {
  const [state, setState] = useState<PushState | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let alive = true
    void readPushState().then((s) => {
      if (alive) setState(s)
    })
    return () => {
      alive = false
    }
  }, [])

  if (state === null) return null
  // 로그인 없이 한 예매는 누구 기기인지 몰라 알림이 가지 않습니다 — 약속하지 않고 원래 안내를 둡니다
  if (!hasAuthToken()) return <AddToHome banner ticket />
  if (state === 'on') return <p className="d4__guide">입금이 확인되면 이 기기로 알려 드립니다.</p>
  if (state === 'unsupported') return <AddToHome banner paid />
  // 거부했거나 아직 설정 전이면 켤 길이 없습니다 — 약속하지 않고 원래 안내를 둡니다
  if (state !== 'off') return <AddToHome banner ticket />

  return (
    <div className="ocj">
      <div className="ocj__row">
        <span className="ocj__main">
          <span className="ocj__title">입금이 확인되면 알림 받기</span>
          <span className="ocj__sub">확인되는 대로 이 기기로 알려 드립니다</span>
        </span>
        <button
          type="button"
          className="ocj__go ocj__go--on"
          disabled={busy}
          onClick={async () => {
            setBusy(true)
            const res = await enablePush()
            setState(res.state)
            setBusy(false)
          }}
        >
          {busy ? '켜는 중…' : '알림 받기'}
        </button>
      </div>
    </div>
  )
}

export default PaidPushAsk
