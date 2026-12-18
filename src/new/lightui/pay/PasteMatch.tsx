import { useState } from 'react'
import Button from '../components/Button.tsx'
import { matchPaste } from '../../../../server/lib/depositText.js'
import { deskFailMessage, type DeskRow, type DeskShow } from './clubDesk.ts'
import './PasteMatch.css'

const won = (n: number) => `${n.toLocaleString('ko-KR')}원`

type Found = ReturnType<typeof matchPaste>

/**
 * 은행 앱의 입금 내역을 붙여 넣어, 맞는 예매를 한 번에 확인합니다.
 *
 * 예매가 백 건이면 통장과 명단을 백 번 번갈아 봐야 했습니다. 내역을 통째로
 * 붙이면 이름과 금액이 같은 줄을 찾아 줍니다. **확인은 운영진이 보고
 * 누릅니다** — 맞춘 줄을 그대로 보여 주고, 누르기 전에는 아무것도 바뀌지
 * 않습니다.
 *
 * 붙인 글은 이 기기에서만 읽습니다. 남의 입금과 잔액이 들어 있어서 서버로
 * 보내지 않고, 적어 두지도 않습니다 (맞추는 규칙: `server/lib/depositText.js`).
 */
const PasteMatch = ({
  rows,
  shows,
  onConfirm,
}: {
  /** 입금을 기다리는 예매 */
  rows: DeskRow[]
  shows: DeskShow[]
  onConfirm: (id: string) => Promise<void>
}) => {
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [found, setFound] = useState<Found | null>(null)
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(0)
  const [failed, setFailed] = useState('')

  const amountOf = (row: DeskRow) =>
    // 추가 구매분은 따로 확인하므로 이 줄이 기다리는 금액에서 뺍니다
    (shows.find((s) => s.id === row.eventId)?.price ?? 0) * row.headcount + (row.addonTotal ?? 0) - (row.addonDue ?? 0)
  const rowOf = (id: string) => rows.find((r) => r.id === id)

  const look = () => {
    setDone(0)
    setFailed('')
    setFound(
      matchPaste(
        text,
        rows.map((r) => ({ id: r.id, name: r.name, amount: amountOf(r) })),
      ),
    )
  }

  const confirmAll = async () => {
    if (!found || busy) return
    setBusy(true)
    setFailed('')
    let ok = 0
    try {
      // 하나씩 올립니다. 중간에 거절당하면 거기서 멈추고 까닭을 말합니다
      for (const m of found.matches) {
        await onConfirm(m.id)
        ok += 1
      }
      setText('')
      setFound(null)
    } catch (e) {
      setFailed(deskFailMessage(e))
    } finally {
      setDone(ok)
      setBusy(false)
    }
  }

  if (!open) {
    return (
      <button type="button" className="pm__open" onClick={() => setOpen(true)}>
        입금 내역 붙여 넣어 한 번에 확인
      </button>
    )
  }

  const nothing =
    found && found.matches.length === 0 && found.differs.length === 0 && found.unclear.length === 0

  return (
    <div className="lui-card pm">
      <p className="pm__lead">
        은행 앱의 입금 내역을 복사해 붙여 넣으시면 예매자 이름과 금액이 같은 입금을
        찾습니다. 붙여 넣은 글은 이 기기 밖으로 나가지 않습니다.
      </p>
      <textarea
        className="lui-input pm__text"
        rows={5}
        value={text}
        onChange={(e) => {
          setText(e.target.value)
          setFound(null)
        }}
        placeholder="입금 내역을 여기에 붙여 넣으세요"
      />
      <div className="pm__actions">
        <Button size="sm" variant="ghost" disabled={!text.trim() || busy} onClick={look}>
          예매와 비교하기
        </Button>
        <button type="button" className="pm__close" onClick={() => setOpen(false)}>
          닫기
        </button>
      </div>

      {done > 0 && <p className="pm__done">{done}건을 입금 확인했습니다.</p>}
      {failed && <p className="pm__warn">{failed}</p>}

      {nothing && (
        <p className="pm__none">
          일치하는 입금을 찾지 못했습니다. 입금자 이름과 금액이 보이게 복사하셨는지 확인해 주세요.
        </p>
      )}

      {found && found.matches.length > 0 && (
        <>
          <p className="pm__title">이름과 금액이 일치하는 예매 {found.matches.length}건</p>
          {found.matches.map((m) => {
            const row = rowOf(m.id)
            if (!row) return null
            return (
              <div key={m.id} className="pm__row">
                <div className="pm__row-top">
                  <span className="pm__name">{row.name}</span>
                  <span className="pm__amount">{won(amountOf(row))}</span>
                </div>
                <p className="pm__line">{m.line}</p>
              </div>
            )
          })}
          <Button block disabled={busy} onClick={() => void confirmAll()}>
            {busy ? '저장 중' : `${found.matches.length}건 입금 확인`}
          </Button>
        </>
      )}

      {found && found.differs.length > 0 && (
        <>
          <p className="pm__title">금액이 다른 입금 {found.differs.length}건</p>
          {found.differs.map((m) => {
            const row = rowOf(m.id)
            if (!row) return null
            return (
              <div key={m.id} className="pm__row">
                <div className="pm__row-top">
                  <span className="pm__name">{row.name}</span>
                  <span className="pm__amount">
                    예매 {won(amountOf(row))} · 입금 {won(m.seen)}
                  </span>
                </div>
                <p className="pm__line">{m.line}</p>
              </div>
            )
          })}
          <p className="pm__note">금액이 달라 한 번에 확인하지 않습니다. 아래 목록에서 확인해 주세요.</p>
        </>
      )}

      {found && found.unclear.length > 0 && (
        <>
          <p className="pm__title">이름과 금액이 같은 예매 {found.unclear.length}건</p>
          <p className="pm__note">
            {Array.from(new Set(found.unclear.map((m) => rowOf(m.id)?.name).filter(Boolean))).join(', ')}
            {' — '}
            같은 이름으로 같은 금액을 예매한 사람이 둘 이상이라 누구의 입금인지 구분할 수 없습니다. 아래 목록에서 확인해 주세요.
          </p>
        </>
      )}
    </div>
  )
}

export default PasteMatch
