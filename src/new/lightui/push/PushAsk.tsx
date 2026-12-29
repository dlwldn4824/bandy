import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { P } from '../paths.ts'
import { useRemembered } from '../local/remember.ts'
import { enablePush, readPushState, syncPushToken, onForegroundPush, type PushState } from './push.ts'
import { hasAuthToken } from '../auth/bandyApi.ts'
import '../auth/OtherClubJoins.css'

/**
 * 홈의 「폰 알림 켜기」 — 로그인한 사람에게.
 *
 * 처음에는 운영진에게만 물었습니다(참여 신청). 이제 부원과 예매한 사람에게도
 * 공연 소식이 가므로 로그인한 사람 모두에게 묻고, 글만 다르게 둡니다.
 *
 * 참여 신청이 와도 앱을 열어 봐야 알았습니다. 알림을 켤 수 있는 기기에서, 아직
 * 안 켠 운영진에게 한 줄로 묻습니다. 권한 창은 버튼을 누른 뒤에만 뜹니다 —
 * 들어오자마자 물으면 대부분 거부하고, 한 번 거부하면 브라우저 설정에서만
 * 되돌릴 수 있습니다.
 *
 * 아이폰은 홈 화면에 추가한 뒤에만 켤 수 있습니다. 못 켜는 기기에는 이 줄이
 * 안 보입니다 (마이 > 「홈 화면에 추가」 에 방법이 있습니다).
 *
 * 홈 화면에 추가한 앱은 브라우저와 로그인이 따로라, 처음 열면 로그인이 풀려
 * 있습니다. 그대로 두면 추가만 하고 알림은 못 켜서, 앱으로 연 사람에게는
 * 로그인부터 안내합니다.
 */
const PushAsk = ({ manager }: { manager: boolean }) => {
  const navigate = useNavigate()
  const [state, setState] = useState<PushState>('unsupported')
  const [busy, setBusy] = useState(false)
  const [later, setLater] = useRemembered<number>('pushAskLater', 0)
  /** 앱을 보고 있는 동안 온 알림 — 브라우저가 띄워 주지 않아 화면에 직접 보여 줍니다 */
  const [arrived, setArrived] = useState<{ title: string; body: string } | null>(null)

  useEffect(() => {
    let alive = true
    let stop = () => {}
    void readPushState().then((s) => {
      if (!alive) return
      setState(s)
      if (s !== 'on') return
      // 켜 둔 기기는 토큰을 서버에 올려 두고, 보고 있는 동안 온 알림을 받습니다
      syncPushToken()
      void onForegroundPush((msg) => {
        setArrived(msg)
        window.setTimeout(() => setArrived(null), 6000)
      }).then((off) => {
        if (alive) stop = off
        else off()
      })
    })
    return () => {
      alive = false
      stop()
    }
  }, [])

  if (arrived) {
    return (
      <div className="ocj">
        <div className="ocj__row">
          <span className="ocj__main">
            <span className="ocj__title">{arrived.title}</span>
            <span className="ocj__sub">{arrived.body}</span>
          </span>
        </div>
      </div>
    )
  }

  // 「나중에」 를 누르면 사흘 동안 묻지 않습니다
  const snoozed = Date.now() - later < 3 * 24 * 60 * 60 * 1000
  if (state !== 'off' || snoozed) return null

  // 누구 기기인지 모르면 보낼 곳이 없습니다 — 로그인 전에는 앱으로 연 사람에게만 로그인을 안내합니다
  if (!hasAuthToken()) {
    const installed =
      window.matchMedia?.('(display-mode: standalone)').matches === true ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true
    if (!installed) return null
    return (
      <div className="ocj">
        <div className="ocj__row">
          <span className="ocj__main">
            <span className="ocj__title">로그인하고 공연 알림 받기</span>
            <span className="ocj__sub">예매가 열리거나 일시 · 공연장이 바뀌면 알려 드립니다</span>
          </span>
          <button type="button" className="ocj__go" onClick={() => setLater(Date.now())}>
            나중에
          </button>
          <button type="button" className="ocj__go ocj__go--on" onClick={() => navigate(P.start())}>
            로그인
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="ocj">
      <div className="ocj__row">
        <span className="ocj__main">
          <span className="ocj__title">
            {manager ? '참여 신청 · 공연 소식을 폰 알림으로 받기' : '공연 소식을 폰 알림으로 받기'}
          </span>
          <span className="ocj__sub">
            {manager
              ? '켜시면 새 부원과 신청, 공연 변경을 이 기기로 알려 드립니다'
              : '켜시면 예매가 열리거나 일시 · 공연장이 바뀔 때 알려 드립니다'}
          </span>
        </span>
        <button type="button" className="ocj__go" onClick={() => setLater(Date.now())}>
          나중에
        </button>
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

export default PushAsk
