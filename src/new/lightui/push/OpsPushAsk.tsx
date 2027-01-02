import { useEffect, useState } from 'react'
import { enablePush, readPushState, type PushState } from './push.ts'
import AddToHome from '../install/AddToHome.tsx'
import Icon from '../components/Icon.tsx'
import '../auth/OtherClubJoins.css'

/**
 * 운영 화면의 「예매 · 입금 · 참여 신청 알림 받기」 — 아직 알림을 안 켠 운영진에게만 보입니다.
 *
 * 서버는 새 예매, 입금 완료 알림, 참여 신청, 링크로 들어온 부원을 운영진에게 보냅니다
 * (`clubEventsApi.js` · `clubJoinsApi.js` 의 `pushToUsers`). 여기 적는 것은 그 네 가지뿐입니다.
 *
 * 바로 켤 수 있는 기기는 그 자리에서 켜고, 못 켜는 기기(아이폰 Safari 등)는 홈 화면 추가로 보냅니다.
 * 이미 켰거나 브라우저에서 막아 둔 기기에는 아무것도 안 그립니다.
 */
const OpsPushAsk = () => {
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

  if (state === 'unsupported') return <AddToHome banner ops />
  if (state !== 'off') return null
  return (
    <div className="ocj ocj--plain">
      <div className="ocj__row">
        <span className="ocj__bell" aria-hidden>
          <Icon name="bell" size={19} />
        </span>
        <span className="ocj__main">
          <span className="ocj__title">운영 알림 받기</span>
          <span className="ocj__sub">새 예매 · 입금 · 참여 신청</span>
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
          {busy ? '켜는 중…' : '켜기'}
        </button>
      </div>
    </div>
  )
}

export default OpsPushAsk
