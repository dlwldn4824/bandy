import { useState } from 'react'
import { useParams } from 'react-router-dom'
import Phone from '../components/Phone.tsx'
import TopBar from '../components/TopBar.tsx'
import SectionHeader from '../components/SectionHeader.tsx'
import ListRow from '../components/ListRow.tsx'
import Button from '../components/Button.tsx'
import Sheet from '../components/Sheet.tsx'
import ReportMenu from '../safety/ReportMenu.tsx'
import { useBlocked } from '../safety/report.ts'
import { P } from '../paths.ts'
import { SIGNS, useMeetings, useShake, type Meeting } from '../people/shake.ts'
import './P5Shake.css'

const nameOf = (m: Meeting) => m.friendName || '이름을 정하지 않은 사람'

/**
 * P5 맞대고 흔들기 — 공연에서 만난 사람을 남깁니다.
 *
 * 짝은 흔들림으로 짐작한 것이라 틀릴 수 있습니다. 그래서 양쪽 화면에 같은
 * 그림을 띄워 서로 확인하게 하고, 둘 다 맞다고 하기 전에는 이름을 적지
 * 않습니다 (`people/shake.ts`).
 *
 * 만난 뒤에 보여 줄 **카드 그림은 아직 없습니다.** `made` 자리에 그 사람의
 * 이름 · 공연 · 포스터 · 두 파동이 `Meeting` 으로 들어와 있으니, 디자인이
 * 나오면 거기에 그립니다.
 */
const P5Shake = () => {
  const { showId = '' } = useParams()
  const { isBlocked } = useBlocked()
  const { meetings, state, reload, remove } = useMeetings()
  const { shake, test, start, answer } = useShake(showId, reload)
  const [removing, setRemoving] = useState<Meeting | null>(null)
  const [failed, setFailed] = useState('')

  // 한 사람은 한 줄 — 여러 공연에서 만났으면 가장 최근 것만 적습니다
  const friends = meetings.filter(
    (m, i) => !isBlocked(m.friendId) && meetings.findIndex((x) => x.friendId === m.friendId) === i,
  )
  const busy = shake.step === 'listening' || shake.step === 'finding' || shake.step === 'matched'

  const removeFriend = (m: Meeting) => {
    setFailed('')
    void remove(m.friendId)
      .then(() => setRemoving(null))
      .catch(() => setFailed('지우지 못했습니다. 인터넷을 확인하고 다시 눌러 주세요.'))
  }

  return (
    <Phone>
      <TopBar fallback={P.live(showId)} title="맞대고 흔들기" />
      <div className="lui-body">
        <div className="p5">
          <div className="p5__gap-14" />
          <h1 className="p5__headline">
            휴대폰을 맞대고
            <br />
            같이 살짝 흔들어 주세요
          </h1>
          <div className="p5__gap-14" />
          <p className="p5__lead">
            두 사람 모두 시작을 누른 뒤, 한 사람이 두 휴대폰을 뒷면끼리 겹쳐 꽉 쥐고 3초쯤 흔듭니다.
          </p>

          <div className="p5__gap-26" />
          <div className="lui-card p5-now" aria-live="polite">
            {shake.step === 'idle' && (
              <p className="p5-now__body">움직임은 시작을 누른 뒤에만 읽습니다. 만남이 남으면 흔들린 모양만 간단히 저장합니다.</p>
            )}
            {shake.step === 'listening' && <p className="p5-now__title">뒷면끼리 겹쳐 꽉 쥐고 흔들어 주세요</p>}
            {shake.step === 'finding' && <p className="p5-now__title">같이 흔든 사람을 찾고 있습니다</p>}
            {shake.step === 'stopped' && <p className="p5-now__body">{shake.message}</p>}
            {shake.step === 'matched' && (
              <>
                <span className="p5-now__sign" role="img" aria-label={SIGNS[shake.sign]?.name}>
                  {SIGNS[shake.sign]?.mark}
                </span>
                <p className="p5-now__title">상대 화면에도 같은 그림이 있나요?</p>
                {shake.answered ? (
                  <p className="p5-now__body">상대의 답을 기다리고 있습니다.</p>
                ) : (
                  <div className="p5-now__pair">
                    <Button variant="ghost" onClick={() => answer(shake.matchId, false)}>
                      아니요
                    </Button>
                    <Button onClick={() => answer(shake.matchId, true)}>네, 같아요</Button>
                  </div>
                )}
              </>
            )}
            {shake.step === 'made' && (
              <>
                <p className="p5-now__title">{nameOf(shake.meeting)} 님을 만났습니다</p>
                <p className="p5-now__body">{shake.meeting.showTitle}</p>
              </>
            )}
            {/* 폰으로 재 볼 때만 서버가 보내 줍니다 — 실제 서비스에서는 뜨지 않습니다 */}
            {test !== undefined && (
              <p className="p5-now__body">
                {test
                  ? `테스트: 닮은 정도 ${test.score.toFixed(2)} (${test.kind === 'turn' ? '회전' : '가속도'})`
                  : '테스트: 점수는 상대 화면에 나옵니다'}
              </p>
            )}
          </div>

          <div className="p5__gap-26" />
          <SectionHeader
            title="공연에서 만난 사람"
            aside={friends.length > 0 ? `${friends.length}명` : undefined}
          />
          <div className="lui-card p5-list">
            {state === 'loading' && <p className="p5-list__none">불러오는 중…</p>}
            {state === 'failed' && (
              <p className="p5-list__none">만난 사람을 불러오지 못했습니다. 잠시 뒤 다시 열어 주세요.</p>
            )}
            {state === 'ready' && friends.length === 0 && (
              <p className="p5-list__none">아직 없습니다. 옆 사람과 맞대고 흔들면 여기에 남습니다.</p>
            )}
            {friends.map((m) => (
              <ListRow
                key={m.id}
                avatar={nameOf(m).slice(0, 1)}
                title={nameOf(m)}
                sub={m.times > 1 ? `${m.showTitle} · 함께한 공연 ${m.times}번` : m.showTitle}
                onClick={() => {
                  setFailed('')
                  setRemoving(m)
                }}
                slotInteractive
                slot={<ReportMenu kind="profile" targetId={m.friendId} targetName={nameOf(m)} compact />}
              />
            ))}
          </div>
          <div className="p5__gap-26" />
        </div>
      </div>

      <Sheet open={removing !== null} title={removing ? nameOf(removing) : ''} onClose={() => setRemoving(null)}>
        <p className="lui-menu__note">
          {failed || '지우면 이 사람과 만난 기록이 두 사람 모두에게서 사라집니다. 되돌릴 수 없습니다.'}
        </p>
        <Button variant="danger" block onClick={() => removing && removeFriend(removing)}>
          만난 기록 지우기
        </Button>
      </Sheet>

      <div className="lui-bottombar">
        <Button block disabled={busy} onClick={start}>
          {shake.step === 'idle' ? '시작' : '다시 흔들기'}
        </Button>
      </div>
    </Phone>
  )
}

export default P5Shake
