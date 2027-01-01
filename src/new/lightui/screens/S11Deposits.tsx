import { useEffect, useMemo, useState } from 'react'
import Phone from '../components/Phone.tsx'
import MoreMenu from '../components/MoreMenu.tsx'
import TopBar from '../components/TopBar.tsx'
import TabBar from '../components/TabBar.tsx'
import Button from '../components/Button.tsx'
import { P } from '../paths.ts'
import { deposits as d, type DepositRow } from '../../mocks/bandyLight.ts'
import { COPY, useTicketStates } from '../pay/ticketState.ts'
import {
  confirmAddon,
  confirmPaid,
  deskFailMessage,
  markRefunded,
  useDesk,
  type DeskRow,
  type DeskShow,
} from '../pay/clubDesk.ts'
import { forget } from '../local/outbox.ts'
import PasteMatch from '../pay/PasteMatch.tsx'
import { freshClub, useIsDemoClub } from '../clubs/owner.ts'
import { copyText } from '../share/share.ts'
import './S11Deposits.css'

/**
 * S11 입금 관리 (주최자) — Figma 214:2
 *
 * 확인한 목록이 `useState` 였습니다. 눌러도 서버는 모르고, 화면을 나가면
 * 확인이 풀렸습니다. 예매자 티켓도 안 열렸습니다 — **돈이 걸린 자리에서
 * 아무 일도 일어나지 않는 버튼**이었습니다.
 *
 * 지금은 셋 다 서버로 갑니다.
 *
 *   확인        `club-confirm-paid` — 통장을 보고 운영진이
 *   확인 물리기  같은 동작의 `paid: false`. 잘못 누를 수 있는 자리입니다
 *   환불 표시    `club-mark-refunded` — **밴디가 돈을 보내지는 않습니다.**
 *               계좌이체라서 보내는 사람은 운영진이고, 여기는 표시입니다.
 *               그 표시가 예매자 화면의 「환불 완료」 로 그대로 갑니다
 *
 * 환불 탭이 목록만 그리고 단추가 없었습니다. 그런데 예매자 화면은 「운영진이
 * 확인한 뒤 돌려줍니다」 라고 약속합니다. 약속한 말과 되는 일이 맞아야 합니다.
 */
const won = (n: number) => `${n.toLocaleString('ko-KR')}원`

const mdhm = (ms: number | null) => {
  if (!ms) return ''
  const t = new Date(ms)
  return `${t.getMonth() + 1}.${t.getDate()}`
}

/**
 * 입금 자동 확인이 이 줄에 대해 하고 있는 일 — 운영진이 무엇을 해야 하는지로
 * 적습니다. 자동 확인을 쓰지 않는 예매에는 아무것도 적지 않습니다.
 */
const AUTO_HINT: Record<string, string> = {
  pending: '예매자 이름과 금액이 같은 입금이 들어오면 자동으로 확인됩니다.',
  conflict: '이름과 금액이 같은 예매가 또 있어 자동으로 확인할 수 없습니다. 통장을 보고 확인해 주세요.',
  amount_mismatch: '예매 금액과 다른 금액이 들어왔습니다. 통장을 보고 확인해 주세요.',
  wrong_account: '다른 계좌로 들어온 입금입니다. 통장을 보고 확인해 주세요.',
  name_unfit: '이름이 16자를 넘어 자동으로 확인할 수 없습니다. 통장을 보고 확인해 주세요.',
  failed: '자동 확인에 연결하지 못했습니다. 통장을 보고 확인해 주세요.',
  paid_after_cancel: '취소한 뒤에 입금이 들어왔습니다. 환불할 금액이 있는지 통장을 확인해 주세요.',
}

/** 서버 줄을 화면 줄로 — 금액은 공연의 티켓값에서 셉니다 */
function toRow(
  row: DeskRow,
  shows: DeskShow[],
): DepositRow & { id: string; pending?: boolean; auto?: boolean; hint?: string } {
  const price = shows.find((s) => s.id === row.eventId)?.price ?? 0
  // 추가 구매분은 아래 「굿즈 추가 구매」 에서 따로 확인합니다 — 이 줄의 금액에서는 뺍니다
  const owed = price * row.headcount + (row.addonTotal ?? 0) - (row.addonDue ?? 0)
  const when =
    row.payState === 'refunded'
      ? `${mdhm(row.refundedAt)} 환불`
      : row.paidAt
        ? `${mdhm(row.paidAt)} 입금`
        : `${mdhm(row.createdAt)} 예매`
  return {
    id: row.id,
    name: row.name,
    // 티켓값 × 매수 + 굿즈 · 음료. 0원이면 금액 대신 매수를 적습니다 — 모르는 금액을 지어내지 않습니다.
    amount: owed > 0 ? won(owed) : `${row.headcount}매`,
    sub: [`${row.headcount}매`, row.eventTitle, when].filter(Boolean).join(' · '),
    reported: row.payState === 'reported',
    state: COPY[row.payState].pill,
    pending: row.pending,
    auto: row.paidAuto === true,
    hint: AUTO_HINT[row.autoPay ?? ''],
  }
}

const Row = ({
  row,
  line,
  act,
  actLabel,
  note,
  live,
  pending,
  auto,
  hint,
  refundTo,
}: {
  row: DepositRow
  line?: boolean
  /** 이 줄에서 할 수 있는 일 — 없으면 상태 문구만 */
  act?: () => void
  actLabel?: string
  /** 할 수 있는 일이 없는 까닭 */
  note?: string
  /** 이 기기의 티켓과 묶인 줄 — 눌러서 실제로 열리는 유일한 줄입니다 */
  live?: boolean
  /** 아직 서버에 못 올린 줄 */
  pending?: boolean
  /** 입금이 맞아서 자동으로 확인된 줄 */
  auto?: boolean
  /** 자동 확인이 이 줄에 대해 하고 있는 일 */
  hint?: string
  /** 예매자가 취소하며 적은 환불 계좌 */
  refundTo?: { name: string; account: string; holder: string } | null
}) => (
  <div className={`s11-row${line ? ' s11-row--line' : ''}`}>
    <div className="s11-row__top">
      <span className="s11-row__who">
        <span className="s11-row__name">{row.name}</span>
        {/* 예매자가 「입금했어요」 를 누른 건 — 통장을 볼 차례인 줄 */}
        {row.reported && <span className="s11__reported">입금 완료 알림</span>}
        {live && <span className="s11__live">이 기기</span>}
        {pending && <span className="s11__live">저장 대기 중</span>}
        {auto && <span className="s11__live">자동 확인</span>}
      </span>
      <span className="s11-row__amount">{row.amount}</span>
    </div>
    <div className="s11-row__bottom">
      <span className="s11-row__sub">{row.sub}</span>
      {act && actLabel ? (
        <button type="button" className="s11__confirm" onClick={act}>
          {actLabel}
        </button>
      ) : (
        <span className="s11-row__state">{note ?? row.state}</span>
      )}
    </div>
    {hint && <p className="s11-row__hint">{hint}</p>}
    {refundTo && (
      <p className="s11-row__hint s11-row__refund">
        <span>
          환불 계좌 · {refundTo.name} {refundTo.account} ({refundTo.holder})
        </span>
        <CopyAccount text={refundTo.account} />
      </p>
    )}
  </div>
)

/** 계좌번호만 복사합니다 — 은행 앱에 붙여 넣을 값 */
const CopyAccount = ({ text }: { text: string }) => {
  const [done, setDone] = useState(false)
  return (
    <button
      type="button"
      className="s11__copy"
      onClick={() => void copyText(text).then((ok) => setDone(ok))}
    >
      {done ? '복사됨' : '계좌번호 복사'}
    </button>
  )
}

type FilterKey = (typeof d.filters)[number]['key']

const S11Deposits = () => {
  const [filter, setFilter] = useState<FilterKey>('need')
  const [failed, setFailed] = useState('')
  const { rows, shows, load, why, waiting, refused, reload } = useDesk()
  // 묶인 줄은 적어 둔 값이 아니라 티켓 상태에서 읽습니다.
  // 예매자가 「입금했어요」 를 누르면 여기 「입금 신고」 가 뜨고, 여기서
  // 확인을 누르면 저쪽 QR 이 열립니다 — 그게 수동 확인의 전부입니다.
  const { stateOf, confirm } = useTicketStates()

  // 알림을 누르고 돌아왔을 때 방금 들어온 건이 보여야 합니다 — 다시 볼 때 한 번 받습니다
  useEffect(() => {
    const again = () => {
      if (document.visibilityState === 'visible') reload()
    }
    document.addEventListener('visibilitychange', again)
    return () => document.removeEventListener('visibilitychange', again)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  // 적어 둔 42건은 멜로딕의 예매입니다 (clubs/owner.ts)
  const demo = useIsDemoClub()
  /** 서버에 예매가 하나도 없을 때만 적어 둔 것을 보여 줍니다 */
  const mock = demo && rows.length === 0

  /** 한 번에 하나만 보냅니다 — 같은 줄을 두 번 누르는 일을 막습니다 */
  const [busy, setBusy] = useState('')
  const run = async (id: string, job: () => Promise<void>) => {
    if (busy) return
    setBusy(id)
    setFailed('')
    try {
      await job()
    } catch (e) {
      setFailed(deskFailMessage(e))
    } finally {
      setBusy('')
    }
  }

  const server = useMemo(() => {
    const need = rows.filter((r) => r.payState === 'waiting' || r.payState === 'reported')
    const paid = rows.filter((r) => r.payState === 'confirmed' || r.payState === 'entered')
    // 돌려줄 돈이 있는 것은 **확인했던 취소**입니다. 안 받은 돈은 돌려줄 것도 없습니다.
    const refund = rows.filter(
      (r) =>
        r.payState === 'refunded' ||
        // 입금했다고 알리기만 하고 취소한 사람이 환불 계좌를 적었으면 그것도 봐야 합니다
        (r.payState === 'cancelled' && (r.paidAt || r.autoPay === 'paid_after_cancel' || r.refundAccount)),
    )
    return {
      need: need.sort((a, b) => Number(b.payState === 'reported') - Number(a.payState === 'reported')),
      // 예매한 뒤에 더 담은 굿즈 · 음료 — 티켓과 따로 받는 돈입니다
      addon: rows.filter((r) => r.addonDue > 0 && r.payState !== 'cancelled' && r.payState !== 'refunded'),
      paid,
      refund,
    }
  }, [rows])

  // 적어 둔 줄 — 서버에 예매가 없을 때만 (예전 화면 그대로)
  const [confirmed, setConfirmed] = useState<string[]>([])
  const mockLive = (mock ? d.needCheck : []).map((r) =>
    r.showId ? { ...r, reported: stateOf(r.showId) === 'reported', state: COPY[stateOf(r.showId)].pill } : r,
  )
  const mockNeed = mockLive.filter((r) => !confirmed.includes(r.name) && r.state !== '입금 확인됨')
  const mockMoved = mockLive.filter((r) => confirmed.includes(r.name) || r.state === '입금 확인됨')
  const mockPaid = mock
    ? [...mockMoved.map((r) => ({ ...r, reported: false, state: '입금 완료' })), ...d.paid]
    : []
  const mockRefunded = mock ? d.refunded : []

  const counts: Record<FilterKey, number> = {
    need: mock ? mockNeed.length : server.need.length + server.addon.length,
    paid: mock ? d.done + mockMoved.length : server.paid.length,
    refund: mock ? mockRefunded.length : server.refund.length,
  }
  const total = mock
    ? d.total
    : rows.filter((r) => r.payState !== 'cancelled' && r.payState !== 'refunded').length

  return (
    <Phone>
      <TopBar
        title="입금 관리"
        right={
          <MoreMenu
            items={[
              { label: '정산 보기', to: P.settlement },
              {
                label: '입금 안내 다시 보내기',
                note: '아직 입금하지 않은 사람에게 계좌와 기한을 다시 알려 줍니다. 하루 한 번만 보낼 수 있습니다.',
              },
            ]}
          />
        }
      />
      <div className="lui-body">
        <div className="s11">
          <p className="s11__line">
            {mock ? d.summaryLine : total > 0 ? `예매 ${total}건 중 ${counts.paid}건 입금 완료` : freshClub.deposits}
          </p>
          <div className="s11__gap-6" />
          <p className="s11__big">
            {counts.paid} <em>/ {total}</em>
          </p>
          <div className="s11__gap-18" />
          <div className="s11__filters">
            {d.filters.map((f) => (
              <button
                key={f.key}
                type="button"
                aria-pressed={f.key === filter}
                className={`s11-filter${f.key === filter ? ' s11-filter--on' : ''}`}
                onClick={() => setFilter(f.key)}
              >
                {f.label} {counts[f.key]}
              </button>
            ))}
          </div>

          {/* 지금 보고 있는 것이 서버 것인지 — 베껴 둔 것이면 그렇다고 말합니다 */}
          {!mock && load === 'offline' && (
            <>
              <div className="s11__gap-18" />
              <p className="s11__warn">
                인터넷에 연결되지 않아 마지막으로 저장된 목록을 보고 있습니다. 확인은 연결된 뒤에
                눌러 주세요.
              </p>
            </>
          )}
          {!mock && load === 'refused' && (
            <>
              <div className="s11__gap-18" />
              <p className="s11__warn">{deskFailMessage(why)}</p>
            </>
          )}
          {failed !== '' && (
            <>
              <div className="s11__gap-18" />
              <p className="s11__warn">{failed}</p>
            </>
          )}
          {waiting.length > 0 && (
            <>
              <div className="s11__gap-18" />
              <p className="s11__warn">
                저장 대기 중인 항목 {waiting.length}건이 있습니다. 연결되면 자동으로 전송됩니다.
              </p>
            </>
          )}
          {refused.map((p) => (
            <div key={p.id} className="s11__refused">
              <p className="s11__warn">{deskFailMessage(p.error)}</p>
              <button type="button" className="s11__drop" onClick={() => forget(p.id)}>
                목록에서 삭제
              </button>
            </div>
          ))}

          <div className="s11__gap-24" />

          {filter === 'need' && (
            <>
              {/* 확인할 예매가 여럿일 때 통장과 명단을 번갈아 보지 않게 */}
              {!mock && server.need.length > 0 && (
                <>
                  <PasteMatch rows={server.need} shows={shows} onConfirm={(id) => confirmPaid(id, true)} />
                  <div className="s11__gap-24" />
                </>
              )}
              {!mock && server.addon.length > 0 && (
                <>
                  <div className="s11__sec">
                    <span className="s11__sec-title">굿즈 추가 구매</span>
                    <span className="s11__sec-aside">예매한 뒤에 추가로 구매한 금액</span>
                  </div>
                  <div className="s11__gap-6" />
                  {server.addon.map((row, i) => (
                    <Row
                      key={row.id}
                      row={{
                        name: row.name,
                        amount: won(row.addonDue),
                        sub: [row.dueText, row.eventTitle].filter(Boolean).join(' · '),
                      }}
                      line={i < server.addon.length - 1}
                      actLabel={busy === `addon:${row.id}` ? '저장 중' : '추가 입금 확인'}
                      act={() => void run(`addon:${row.id}`, () => confirmAddon(row.id))}
                    />
                  ))}
                  <div className="s11__gap-24" />
                </>
              )}
              <div className="s11__sec">
                <span className="s11__sec-title">확인 필요한 예매</span>
                <span className="s11__sec-aside">입금 완료를 알린 예매 먼저</span>
              </div>
              <div className="s11__gap-6" />
              {(mock ? mockNeed.length : server.need.length) === 0 ? (
                <p className="s11__empty">{mock ? d.empty.need : freshClub.depositsBody}</p>
              ) : mock ? (
                mockNeed.map((row, i) => (
                  <Row
                    key={row.name}
                    row={row}
                    line={i < mockNeed.length - 1}
                    live={Boolean(row.showId)}
                    actLabel="확인"
                    act={() => {
                      if (row.showId) confirm(row.showId)
                      setConfirmed((prev) => [...prev, row.name])
                    }}
                  />
                ))
              ) : (
                server.need.map((row, i) => {
                  const view = toRow(row, shows)
                  return (
                    <Row
                      key={row.id}
                      row={view}
                      pending={view.pending}
                      hint={view.hint}
                      line={i < server.need.length - 1}
                      actLabel={busy === row.id ? '저장 중' : '확인'}
                      act={() => void run(row.id, () => confirmPaid(row.id, true))}
                    />
                  )
                })
              )}

              {mock && (
                <>
                  <div className="s11__gap-26" />
                  {/* 적어 둔 「1건」 을 적고 있었습니다 — 아래 줄에서 셉니다 */}
                  <div className="s11__sec">
                    <span className="s11__sec-title">기한이 지난 예매</span>
                    <span className="s11__sec-aside">{d.expired.length}건</span>
                  </div>
                  <div className="s11__gap-6" />
                  {d.expired.map((row) => (
                    <Row key={row.name} row={row} />
                  ))}
                </>
              )}
            </>
          )}

          {filter === 'paid' && (
            <>
              {/* 「최근 3건만 보여 줍니다」 라고 적혀 있었습니다. 세 건이라고
                  말해 놓고 다섯 줄이 서는 날이 있었습니다 — 센 수를 적습니다 */}
              <div className="s11__sec">
                <span className="s11__sec-title">입금이 끝난 예매</span>
                <span className="s11__sec-aside">
                  {(mock ? mockPaid.length : server.paid.length)}건
                </span>
              </div>
              <div className="s11__gap-6" />
              {counts.paid === 0 ? (
                <p className="s11__empty">{d.empty.paid}</p>
              ) : mock ? (
                mockPaid.map((row, i) => <Row key={row.name} row={row} line={i < mockPaid.length - 1} />)
              ) : (
                server.paid.map((row, i) => {
                  const view = toRow(row, shows)
                  return (
                    <Row
                      key={row.id}
                      row={view}
                      pending={view.pending}
                      auto={view.auto}
                      line={i < server.paid.length - 1}
                      /* 이미 들어온 사람은 여기서 풀지 않습니다 — 입장을
                         되돌리는 길은 입장 관리에 있습니다. 여기서 풀면
                         들어와 있는 사람이 입금 전으로 돌아갑니다 */
                      note={row.payState === 'entered' ? '입장함' : undefined}
                      actLabel={
                        row.payState === 'entered' ? undefined : busy === row.id ? '저장 중' : '확인 취소'
                      }
                      act={
                        row.payState === 'entered'
                          ? undefined
                          : () => void run(row.id, () => confirmPaid(row.id, false))
                      }
                    />
                  )
                })
              )}
            </>
          )}

          {filter === 'refund' && (
            <>
              <div className="s11__sec">
                <span className="s11__sec-title">환불한 예매</span>
                <span className="s11__sec-aside">{counts.refund}건</span>
              </div>
              <div className="s11__gap-6" />
              <p className="s11__note">
                환불은 운영진이 직접 이체합니다. 이체한 뒤 환불 완료로 표시하면 예매자에게도 표시되고, 환불 계좌는 지워집니다.
              </p>
              <div className="s11__gap-6" />
              {counts.refund === 0 ? (
                <p className="s11__empty">{d.empty.refund}</p>
              ) : mock ? (
                mockRefunded.map((row, i) => (
                  <Row key={row.name} row={row} line={i < mockRefunded.length - 1} />
                ))
              ) : (
                server.refund.map((row, i) => {
                  const view = toRow(row, shows)
                  const done = row.payState === 'refunded'
                  return (
                    <Row
                      key={row.id}
                      row={view}
                      pending={view.pending}
                      hint={row.autoPay === 'paid_after_cancel' ? view.hint : undefined}
                      refundTo={done ? null : row.refundAccount}
                      line={i < server.refund.length - 1}
                      actLabel={
                        busy === row.id ? '저장 중' : done ? '환불 표시 취소' : '환불 완료로 표시'
                      }
                      act={() => void run(row.id, () => markRefunded(row.id, !done))}
                    />
                  )
                })
              )}
            </>
          )}

          <div className="s11__gap-22" />
          <Button variant="ghost" onClick={reload}>
            새로고침
          </Button>
        </div>
      </div>
      {/* 운영 화면의 집은 운영 탭입니다 — 들어온 길과 켜진 탭이 같아야 합니다 */}
      <TabBar active="ops" />
    </Phone>
  )
}

export default S11Deposits
