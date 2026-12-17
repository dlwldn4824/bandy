import { useEffect, useState } from 'react'
import ListRow from '../components/ListRow.tsx'
import SectionHeader from '../components/SectionHeader.tsx'
import Toggle from '../components/Toggle.tsx'
import { readPushState, enablePush, disablePush, type PushState } from './push.ts'
import './PushRow.css'

/**
 * 이 기기에서 알림 받기.
 *
 * 아래의 종류별 토글(공연 D-1, 입금 확인 …)은 "무엇을 보낼지" 이고, 이 줄은
 * "이 기기가 받을 수 있는지" 입니다. 둘을 같은 카드에 섞어 두면, 알림이 안 와서
 * 들어온 사람이 종류별 토글만 보고 켜져 있다고 착각합니다.
 *
 * 권한 창은 토글을 누른 직후에만 띄웁니다 — 들어오자마자 묻는 앱은 대부분
 * 거부당하고, 한 번 거부되면 브라우저 설정에 들어가야 되돌릴 수 있습니다.
 */

const SAY: Record<PushState, { sub: string; can: boolean }> = {
  on: { sub: '참여 신청이 오거나 받아들여지면 이 기기로 알려 드립니다', can: true },
  off: { sub: '켜시면 참여 신청이 오거나 받아들여졌을 때 알림이 옵니다', can: true },
  denied: {
    sub: '이 브라우저에서 알림을 막아 뒀습니다. 주소창 옆 자물쇠에서 풀 수 있습니다',
    can: false,
  },
  unsupported: {
    sub: '이 브라우저에서는 알림을 받을 수 없습니다. 아이폰은 홈 화면에 추가하면 됩니다',
    can: false,
  },
  unconfigured: { sub: '준비 중입니다', can: false },
}

const PushRow = () => {
  const [state, setState] = useState<PushState>('off')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let alive = true
    readPushState().then((s) => {
      if (alive) setState(s)
    })
    return () => {
      alive = false
    }
  }, [])

  const flip = async (next: boolean) => {
    if (busy) return
    if (!next) {
      disablePush()
      setState('off')
      return
    }
    setBusy(true)
    const res = await enablePush()
    setState(res.state)
    setBusy(false)
  }

  const say = SAY[state]

  /*
    아직 못 켜는 기능은 줄을 아예 안 그립니다.

    「준비 중이에요」 라고 적어 두면 쓰려던 사람이 한 번 누르고,
    안 되는 걸 확인하고, 다음에 또 누릅니다. 못 쓰는 줄이 자리를
    차지하면 쓸 수 있는 줄이 밀립니다. 켤 수 있게 되면 그때
    나타납니다 (VITE_FIREBASE_VAPID_KEY).
  */
  if (state === 'unconfigured') return null

  return (
    <>
      <div className="pushrow__gap" />
      <SectionHeader title="알림 받기" />
    <div className="lui-card pushrow">
      <ListRow
        title="이 기기에서 알림 받기"
        sub={say.sub}
        slot={
          <Toggle
            on={state === 'on'}
            label="이 기기에서 알림 받기"
            onChange={flip}
            disabled={!say.can || busy}
          />
        }
      />
    </div>
    </>
  )
}

export default PushRow
