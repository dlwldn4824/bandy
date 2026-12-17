import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Phone from '../components/Phone.tsx'
import MoreMenu from '../components/MoreMenu.tsx'
import TopBar from '../components/TopBar.tsx'
import SectionHeader from '../components/SectionHeader.tsx'
import SummaryBox from '../components/SummaryBox.tsx'
import ListRow from '../components/ListRow.tsx'
import Button from '../components/Button.tsx'
import ConnectedResult from '../components/ConnectedResult.tsx'
import { P } from '../paths.ts'
import { DEMO } from '../demo.ts'
import { myClub, proposal as pr } from '../../mocks/bandyLight.ts'
import { subjectParticle, withParticle } from '../korean.ts'
import './S6Proposal.css'

/** 「멜로딕과 하모닉이」 — 받침에 맞춰 조사를 고릅니다 */
function connectedLine(mine: string, theirs: string) {
  const a = mine.split(' · ')[0]
  const b = theirs.split(' · ')[0]
  return `${a}${withParticle(a)} ${b}${subjectParticle(b)}`
}

/**
 * S6 받은 제안 상세 — Figma 209:2
 *
 * 제안을 주고받는 길은 아직 서버에 없습니다. 이 화면의 값은 전부 적어 둔
 * 것이라 데모에서만 그립니다. 전에는 주소만 알면 누구에게나 하모닉의
 * 제안이 열렸고, 수락을 누르면 「멜로딕과 하모닉이 연결되었어요」 가 떴습니다.
 */
const S6Proposal = () => (DEMO ? <DemoProposal /> : <NoProposal />)

/** 데모 밖에서는 받은 제안이 없다고 말하고, 실제로 신청을 받는 자리로 보냅니다 */
const NoProposal = () => {
  const navigate = useNavigate()
  return (
    <Phone>
      {/* 뒤로는 온 길로 갑니다. 운영 화면으로 못 박으면 부원이 주소로 들어왔을 때
          들어온 적 없는 운영진 게이트를 만납니다. */}
      <TopBar title="받은 제안" />
      <div className="lui-body">
        <div className="s6">
          <div className="s6__gap-14" />
          <div className="lui-card s6__none">
            <p className="s6__none-title">받은 제안이 없습니다</p>
            <p className="s6__none-body">
              다른 동아리가 보낸 교류 신청은 「우리의 연결」 에서 확인하실 수 있습니다. 수락과 거절도 같은
              화면에서 하실 수 있습니다.
            </p>
            <Button block variant="ghost" onClick={() => navigate(P.connections)}>
              우리의 연결 보기
            </Button>
          </div>
        </div>
      </div>
    </Phone>
  )
}

/** 데모에서 그리는 적어 둔 제안 */
const DemoProposal = () => {
  const navigate = useNavigate()
  // 수락한 순간 이 화면 위에 「연결되었어요」 (C4) 가 덮입니다
  const [connected, setConnected] = useState(false)

  return (
    <Phone>
      <TopBar
        fallback={P.clubOps} title="받은 제안"
        right={
          <MoreMenu
            items={[
              { label: '대화 열기', to: P.chat('1') },
              {
                label: '신고하기',
                danger: true,
                note: '신고 내용은 운영팀만 봅니다. 상대 동아리에는 누가 신고했는지 전해지지 않습니다.',
              },
            ]}
          />
        }
      />
      <div className="lui-body">
        <div className="s6">
          <div className="s6__gap-14" />

          <div className="lui-card s6__from">
            <div className="s6__from-row">
              <span className="s6__from-avatar">{pr.from.initial}</span>
              <span className="s6__from-main">
                <span className="s6__from-name">{pr.from.name}</span>
                <span className="s6__from-sub">{pr.from.sub}</span>
              </span>
              <span className="lui-pill s6__badge">{pr.from.badge}</span>
            </div>
          </div>

          <div className="s6__gap-26" />
          <SectionHeader title="보낸 메시지" />
          <div className="lui-card s6__message">{pr.message}</div>

          <div className="s6__gap-26" />
          <SectionHeader title="제안 조건" />
          <SummaryBox items={pr.terms} />

          <div className="s6__gap-26" />
          {/* 적어 둔 `pastCount` 가 아니라 아래에 실제로 선 줄을 셉니다 */}
          <SectionHeader title="하모닉의 지난 공연" aside={String(pr.past.length)} />
          <div className="lui-card s6__past">
            {pr.past.map((row) => (
              <ListRow
                key={row.title}
                title={row.title}
                sub={row.sub}
                chevron
                onClick={() => navigate(P.show('glow'))}
              />
            ))}
          </div>

          <div className="s6__gap-26" />
          <p className="s6__notice">{pr.notice}</p>
        </div>
      </div>

      <div className="lui-bottombar s6__bottom">
        {/* 규칙 1 — 기본 버튼은 「수락」 하나, 나머지는 외곽선 */}
        <Button variant="ghost" onClick={() => navigate(P.clubs)}>
          거절
        </Button>
        <Button variant="ghost" onClick={() => navigate(P.chat('harmonic'))}>
          대화
        </Button>
        <Button onClick={() => setConnected(true)}>수락</Button>
      </div>

      {connected && (
        <ConnectedResult
          overlay
          pair={[myClub.initial, pr.from.initial]}
          headline={[connectedLine(myClub.name, pr.from.name), '연결되었습니다']}
          onSeeRecord={() => navigate(P.connection('harmonic'))}
          onSecondary={() => navigate(P.clubs)}
        />
      )}
    </Phone>
  )
}

export default S6Proposal
