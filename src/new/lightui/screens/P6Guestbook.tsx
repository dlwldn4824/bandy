import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import Phone from '../components/Phone.tsx'
import MoreMenu from '../components/MoreMenu.tsx'
import TopBar from '../components/TopBar.tsx'
import SectionHeader from '../components/SectionHeader.tsx'
import Button from '../components/Button.tsx'
import { P } from '../paths.ts'
import { useGoBack } from '../useGoBack.ts'
import ReportMenu from '../safety/ReportMenu.tsx'
import { withoutBlocked } from '../safety/report.ts'
import {
  addGuestbookEntry,
  entryWhen,
  guestbookFailMessage,
  useGuestbook,
  GUESTBOOK_MAX,
} from '../shows/guestbook.ts'
import { guestbook as g } from '../../mocks/bandyLight.ts'
import './P6Guestbook.css'
import { PEOPLE_ON } from '../people/enabled.ts'

const WHO = ['이름 공개', '익명'] as const

/**
 * P6 방명록 — Figma 298:2
 *
 * 「남기기」 가 `navigate(P.live(showId))` 뿐이었습니다. 적은 말이 어디에도
 * 안 남았습니다 — 뒤로 가는 단추에 「남기기」 라고 적어 둔 것과 같았고,
 * 아래 「남겨진 말」 셋도 적어 둔 값이라 내가 적은 것은 거기에도 안
 * 끼었습니다. 공연장에서 적는 것은 다시 적을 수 없는 말입니다.
 */
const P6Guestbook = () => {
  const navigate = useNavigate()
  const goBack = useGoBack()
  /*
    주소에 공연이 없을 때 데모 공연으로 떨어지고 있었습니다. 길이
    바뀌거나 주소가 모자라면 조용히 남의(적어 둔) 공연이 열립니다.
    없으면 없다고 해야 합니다.
  */
  const { showId = '' } = useParams()
  const [text, setText] = useState('')
  const [who, setWho] = useState<string>(WHO[0])
  const [reporting, setReporting] = useState(false)
  const [sending, setSending] = useState(false)
  const [failed, setFailed] = useState('')

  const { entries, loading, offline, canWrite, reload } = useGuestbook(showId)
  // 차단한 사람의 줄은 목록에서 빠집니다 (안 보이게가 끝이 아니라는 그 규칙)
  const shown = withoutBlocked(entries, (e) => e.authorId)

  const leave = () => {
    setFailed('')
    setSending(true)
    void addGuestbookEntry(showId, text.trim(), who === '익명')
      .then(() => {
        // 남은 것을 확인하고 나갑니다 — 적은 것이 목록에 보여야 남은 것입니다
        setText('')
        return reload()
      })
      .then(() => goBack(P.live(showId)))
      .catch((e) => setFailed(guestbookFailMessage(e)))
      .finally(() => setSending(false))
  }

  return (
    <Phone>
      <TopBar
        fallback={P.live(showId)} title="방명록"
        right={
          <MoreMenu
            items={[
              ...(PEOPLE_ON ? [{ label: '같이 온 사람들', to: P.livePeople(showId) }] : []),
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
        <div className="p6">
          <div className="p6__gap-14" />
          <h1 className="p6__title">{g.title}</h1>

          <div className="p6__gap-14" />
          <p className="p6__lead">{g.lead}</p>

          <div className="p6__gap-14" />
          <textarea
            className="lui-input p6__input"
            placeholder={g.placeholder}
            maxLength={GUESTBOOK_MAX}
            value={text}
            onChange={(e) => setText(e.target.value)}
            disabled={!canWrite}
          />

          <div className="p6__gap-14" />
          <div className="p6__opts">
            <div className="p6__who" role="group" aria-label="이름 공개 여부">
              {WHO.map((w) => (
                <button
                  key={w}
                  type="button"
                  aria-pressed={w === who}
                  className={`p6-who${w === who ? ' p6-who--on' : ''}`}
                  onClick={() => setWho(w)}
                >
                  {w}
                </button>
              ))}
            </div>
            <span className="p6__count">
              {text.length} / {GUESTBOOK_MAX}
            </span>
          </div>

          <div className="p6__gap-26" />
          <SectionHeader title="남긴 글" aside={`${shown.length}개`} />
          {loading && <p className="p6__none">불러오는 중…</p>}
          {/* 서버에 못 닿은 것과 아무도 안 적은 것은 다른 일입니다 */}
          {!loading && offline && (
            <p className="p6__none">서버에 연결되지 않아 방명록을 불러오지 못했습니다.</p>
          )}
          {!loading && !offline && shown.length === 0 && (
            <p className="p6__none">아직 작성된 방명록이 없습니다. 첫 글을 남겨 보세요.</p>
          )}
          <div className="p6__entries">
            {shown.map((entry) => (
              <div key={entry.id} className="lui-card p6-entry">
                <div className="p6-entry__head">
                  <span className="p6-entry__avatar">{entry.initial}</span>
                  <span className="p6-entry__name">{entry.name}</span>
                  <span className="p6-entry__at">{entryWhen(entry.at)}</span>
                  {/* 글 옆에는 어디든 신고가 붙어 있어야 합니다 */}
                  <ReportMenu
                    compact
                    kind="guestbook"
                    targetId={entry.id}
                    blockId={entry.authorId}
                    targetName={entry.name}
                  />
                </div>
                <p className="p6-entry__text">{entry.text}</p>
              </div>
            ))}
          </div>

          <div className="p6__gap-26" />
          <p className="p6__notice">{g.notice}</p>
        </div>
      </div>

      <div className="lui-bottombar lui-bottombar--stack">
        {failed && <p className="p6__failed">{failed}</p>}
        {/* 로그인이 없어서 막힌 것은 다시 눌러서 풀리지 않습니다 —
            무엇을 하면 풀리는지 그 자리에서 말하고 길을 둡니다 */}
        {canWrite ? (
          <Button
            block
            disabled={text.trim().length === 0 || sending}
            onClick={leave}
          >
            {sending ? '남기는 중…' : '남기기'}
          </Button>
        ) : (
          <>
            <p className="p6__failed">로그인하면 방명록을 남길 수 있습니다. 로그인하지 않아도 볼 수 있습니다.</p>
            <Button block onClick={() => navigate(P.start())}>
              로그인하기
            </Button>
          </>
        )}
      </div>
      <ReportMenu
        kind="guestbook"
        targetId={`guestbook:${showId}`}
        targetName="이 방명록"
        openedFromOutside={reporting}
        onOutsideClose={() => setReporting(false)}
      />
    </Phone>
  )
}

export default P6Guestbook
