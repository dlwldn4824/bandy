import Phone from '../components/Phone.tsx'
import TopBar from '../components/TopBar.tsx'
import { P } from '../paths.ts'
import { DEMO } from '../demo.ts'
import SectionHeader from '../components/SectionHeader.tsx'
import Cable from '../components/Cable.tsx'
import { connectionStages as c } from '../../mocks/bandyLight.ts'
import './C3Stages.css'

/**
 * 데모 밖에서 보여 주는 단계.
 *
 * 적어 둔 네 단계 가운데 뒤의 둘(합동 공연 성사, 응원 방문)은 세는 길이
 * 아직 없습니다. 그대로 보여 주면 운영진이 공연을 같이 하고 나서 숫자가
 * 오르기를 기다립니다. 지금 실제로 되는 신청과 수락만 적습니다.
 */
const REAL_STAGES = [
  {
    no: '1. 교류 신청',
    tag: '대기',
    art: 'idle' as const,
    text: '다른 동아리 페이지에서 「교류 신청」 을 누르고 한마디를 적어 보냅니다. 답이 오기 전에는 「우리의 연결」 에서 물릴 수 있어요.',
  },
  {
    no: '2. 교류 수락',
    tag: '연결',
    art: 'connected' as const,
    text: '상대 동아리 운영진이 수락하면 두 동아리 페이지의 교류 동아리에 서로 표시됩니다. 받아들여지지 않은 신청은 다시 보낼 수 있어요.',
  },
]

/**
 * C3 연결 상태 4단계 — Figma 266:2
 *
 * 네 단계 모두 같은 Cable 컴포넌트이고 state 만 다릅니다.
 */
const C3Stages = () => (
  <Phone>
    <TopBar fallback={P.connections} title="연결이 만들어지는 과정" right={<span className="lui-topbar__side" />} />
    <div className="lui-body">
      {DEMO ? (
        <div className="c3">
          <div className="c3__gap-14" />
          <div className="c3__list">
            {c.stages.map((stage) => (
              <div key={stage.no} className="lui-card c3-stage">
                <div className="c3-stage__head">
                  <span className="c3-stage__no">{stage.no}</span>
                  <span className="c3-stage__tag">{stage.tag}</span>
                </div>
                <div className="c3-stage__art">
                  <Cable state={stage.art} width={310} />
                </div>
                <p className="c3-stage__text">
                  {stage.lines[0]}
                  <br />
                  {stage.lines[1]}
                </p>
              </div>
            ))}
          </div>

          <div className="c3__gap-26" />
          <SectionHeader title="무엇을 언제 기록할까" />
          <div className="c3__record">
            <Cable state={c.recordArt} width={310} />
          </div>

          <div className="c3__gap-14" />
          <p className="c3__notice">{c.notice}</p>
        </div>
      ) : (
        <div className="c3">
          <div className="c3__gap-14" />
          <div className="c3__list">
            {REAL_STAGES.map((stage) => (
              <div key={stage.no} className="lui-card c3-stage">
                <div className="c3-stage__head">
                  <span className="c3-stage__no">{stage.no}</span>
                  <span className="c3-stage__tag">{stage.tag}</span>
                </div>
                <div className="c3-stage__art">
                  <Cable state={stage.art} width={310} />
                </div>
                <p className="c3-stage__text">{stage.text}</p>
              </div>
            ))}
          </div>

          <div className="c3__gap-14" />
          <p className="c3__notice">
            신청과 수락은 동아리 운영진이 합니다. 맺은 교류는 어느 쪽 운영진이든 「우리의
            연결」 에서 끊을 수 있어요.
          </p>
        </div>
      )}
    </div>
  </Phone>
)

export default C3Stages
