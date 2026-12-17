import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Phone from '../components/Phone.tsx'
import MoreMenu from '../components/MoreMenu.tsx'
import TopBar from '../components/TopBar.tsx'
import Button from '../components/Button.tsx'
import { P } from '../paths.ts'
import { DEMO } from '../demo.ts'
import ReportMenu from '../safety/ReportMenu.tsx'
import { chat } from '../../mocks/bandyLight.ts'
import sendButton from '../assets/send-button.svg'
import './S9Chat.css'

/** 「오후 2:14」 처럼 목 데이터와 같은 꼴로 */
function nowLabel() {
  return new Date().toLocaleTimeString('ko-KR', { hour: 'numeric', minute: '2-digit' })
}

/**
 * S9 대화 — Figma 212:2
 *
 * 대화를 주고받는 길은 아직 서버에 없습니다. 상대 이름도 말풍선도 적어 둔
 * 것이라 데모에서만 그립니다. 전에는 어느 동아리의 「대화」 를 눌러도 렉사와
 * 나눈 적 없는 대화가 열렸고, 적은 말은 어디에도 가지 않았습니다.
 */
const S9Chat = () => (DEMO ? <DemoChat /> : <NoChat />)

/** 데모 밖에서는 대화가 없다고 말하고, 실제로 한마디를 보낼 수 있는 자리로 보냅니다 */
const NoChat = () => {
  const navigate = useNavigate()
  return (
    <Phone>
      <TopBar title="대화" />
      <div className="lui-body">
        <div className="s9">
          <div className="s9__gap-14" />
          <div className="lui-card s9__none">
            <p className="s9__none-title">주고받은 대화가 없습니다</p>
            <p className="s9__none-body">
              밴디 안에서 대화를 나누는 기능은 아직 열리지 않았습니다. 다른 동아리에는 그 동아리
              페이지의 「교류 신청」 으로 한마디를 보낼 수 있습니다.
            </p>
            <Button block variant="ghost" onClick={() => navigate(P.clubs)}>
              동아리 둘러보기
            </Button>
          </div>
        </div>
      </div>
    </Phone>
  )
}

/** 데모에서 그리는 적어 둔 대화 */
const DemoChat = () => {
  const navigate = useNavigate()
  const [lines, setLines] = useState(chat.lines)
  const [draft, setDraft] = useState('')
  const [reporting, setReporting] = useState(false)

  const send = () => {
    const text = draft.trim()
    if (!text) return
    setLines((prev) => [...prev, { side: 'me' as const, text, at: nowLabel() }])
    setDraft('')
  }

  return (
    <Phone>
      <TopBar
        title={chat.title}
        right={
          <MoreMenu
            items={[
              { label: '제안 내용 다시 보기', to: P.proposal('1') },
              {
                label: '신고 · 차단',
                danger: true,
                onSelect: () => setReporting(true),
              },
            ]}
          />
        }
      />
      <div className="lui-body">
        <div className="s9">
          <div className="s9__gap-14" />

          <div className="s9__thread">
            <div className="s9__day">
              <span>{chat.day}</span>
            </div>
            {lines.map((line, i) => (
              <div key={i} style={{ display: 'contents' }}>
                <div className={`s9__row${line.side === 'me' ? ' s9__row--me' : ''}`}>
                  <p className="s9__bubble">{line.text}</p>
                </div>
                <div className={`s9__row${line.side === 'me' ? ' s9__row--me' : ''}`}>
                  <span className="s9__at">{line.at}</span>
                </div>
              </div>
            ))}
          </div>

          <div className="s9__gap-26" />

          <div className="lui-card s9__joint">
            <div className="s9__joint-head">
              <span className="s9__joint-main">
                <span className="s9__joint-title">{chat.joint.title}</span>
                <span className="s9__joint-sub">{chat.joint.sub}</span>
              </span>
              <button
                type="button"
                className="s9__joint-link"
                onClick={() => navigate(P.proposal('1'))}
              >
                {chat.joint.link}
              </button>
            </div>
            {/* 규칙 1 — 이 화면의 유일한 기본 버튼 */}
            <Button onClick={() => navigate(P.showNew)}>{chat.joint.cta}</Button>
          </div>
        </div>
      </div>

      <div className="lui-bottombar s9__composer">
        <input
          className="lui-input"
          placeholder={chat.inputPlaceholder}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') send()
          }}
        />
        <button
          type="button"
          className="s9__send"
          aria-label="보내기"
          disabled={!draft.trim()}
          onClick={send}
        >
          <img src={sendButton} alt="" />
        </button>
      </div>
      <ReportMenu
        kind="message"
        targetId={`chat:${chat.title}`}
        targetName={chat.title}
        openedFromOutside={reporting}
        onOutsideClose={() => setReporting(false)}
      />
    </Phone>
  )
}

export default S9Chat
