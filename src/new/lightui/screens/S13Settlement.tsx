import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import Phone from '../components/Phone.tsx'
import MoreMenu from '../components/MoreMenu.tsx'
import TopBar from '../components/TopBar.tsx'
import SectionHeader from '../components/SectionHeader.tsx'
import SummaryBox from '../components/SummaryBox.tsx'
import ListRow from '../components/ListRow.tsx'
import Button from '../components/Button.tsx'
import Sheet from '../components/Sheet.tsx'
import { P } from '../paths.ts'
import { settlement as s } from '../../mocks/bandyLight.ts'
import { useBankAccount } from '../pay/bankAccount.ts'
import { freshClub, useIsDemoClub } from '../clubs/owner.ts'
import { useSettleRequest, whenText } from '../pay/settleRequest.ts'
import { deskFailMessage, useDesk } from '../pay/clubDesk.ts'
import { settleOf } from '../pay/settle.ts'
import './S13Settlement.css'
import { DEMO } from '../demo.ts'

/**
 * S13 정산 — Figma 216:2
 *
 * 정산 받을 계좌도 목에 적혀 있었습니다 — 「국민 123456-78-901234 · 멜로딕
 * (이지우)」. 입금 안내에서 걷어낸 것과 **같은 번호**가 여기 한 벌 더 살아
 * 있었습니다. 돈이 들어올 곳이라 틀리면 입금 안내보다 더 나쁩니다.
 *
 * 등록된 계좌가 없으면 지어내지 않고 등록하라고 말합니다.
 */
const won = (n: number) => `${n.toLocaleString('ko-KR')}원`
const dayOf = (ms: number | null) => {
  if (!ms) return ''
  const t = new Date(ms)
  return `${t.getFullYear()}.${t.getMonth() + 1}.${t.getDate()}`
}

/**
 * 실제 동아리의 정산 — 공연마다 받은 금액을 예매에서 더합니다.
 *
 * 전에는 데모 밖에서 늘 「정산할 공연이 아직 없습니다」 였습니다. 공연이 끝나도
 * 그랬습니다 — 서버에서 읽는 길이 없었습니다. 「정산 요청」 은 두지 않습니다:
 * 티켓 값은 예매자가 동아리 계좌로 바로 보내서 밴디가 보내 줄 돈이 없습니다.
 */
const RealSettlement = () => {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const { rows, shows, load, why } = useDesk()
  const { bank, ready: bankReady } = useBankAccount()

  // 초안은 예매를 받은 적이 없습니다. 가까운 날짜부터
  const listed = shows
    .filter((s) => s.stage !== 'draft')
    .sort((a, b) => (b.startsAt ?? 0) - (a.startsAt ?? 0))
  const now = Date.now()
  // 고른 공연이 없으면 가장 최근에 끝난 공연, 끝난 공연이 없으면 제일 가까운 공연
  const pick =
    listed.find((s) => s.id === params.get('show')) ??
    listed.find((s) => (s.startsAt ?? 0) < now) ??
    listed[listed.length - 1]

  if (!pick) {
    const waiting = load === 'loading' || load === 'idle'
    return (
      <Phone>
        <TopBar fallback={P.console} title="정산" />
        <div className="lui-body">
          <div className="s13">
            <div className="s13__gap-26" />
            <div className="lui-card s13-empty">
              <p className="s13-empty__title">
                {waiting
                  ? '불러오는 중입니다'
                  : load === 'refused'
                    ? '운영진만 볼 수 있습니다'
                    : load === 'offline'
                      ? '서버에 연결하지 못했습니다'
                      : freshClub.settlement}
              </p>
              {!waiting && (
                <p className="s13-empty__body">
                  {load === 'refused'
                    ? deskFailMessage(why)
                    : load === 'offline'
                      ? '잠시 뒤에 다시 열어 주세요.'
                      : freshClub.settlementBody}
                </p>
              )}
              {!waiting && (
                <Button variant="ghost" onClick={() => navigate(P.console)}>
                  운영으로
                </Button>
              )}
            </div>
          </div>
        </div>
      </Phone>
    )
  }

  const s = settleOf(rows, pick.id, pick.price)
  const ended = (pick.startsAt ?? 0) < now
  const others = listed.filter((x) => x.id !== pick.id)

  return (
    <Phone>
      <TopBar fallback={P.console} title="정산" />
      <div className="lui-body">
        <div className="s13">
          <div className="s13__gap-14" />
          <div className="lui-card s13__show">
            <ListRow
              title={pick.title}
              sub={[dayOf(pick.startsAt), pick.venueName, ended ? '끝난 공연' : '예정된 공연']
                .filter(Boolean)
                .join(' · ')}
              chevron
              onClick={() => navigate(P.showGuests(pick.id))}
            />
          </div>

          {/* 끝난 공연이면 남은 일이 있는지부터 — 숫자만 보고는 정산이 끝난 것인지 알 수 없었습니다 */}
          {ended && (
            <>
              <div className="s13__gap-14" />
              <p className={`s13__state${s.dueCount > 0 ? ' s13__state--due' : ''}`}>
                {s.dueCount > 0
                  ? `입금 확인 전 예매가 ${s.dueCount}건 남았습니다. 확인하면 정산이 끝납니다.`
                  : '정산이 끝났습니다. 더 하실 일은 없습니다.'}
              </p>
            </>
          )}

          <div className="s13__gap-26" />
          <div className="s13__payout">
            <span className="s13__payout-k">입금 확인된 금액</span>
            <span className="s13__payout-v">{won(s.paid)}</span>
          </div>

          <div className="s13__gap-14" />
          <SummaryBox
            items={[
              {
                k: pick.price > 0 ? `티켓 ${s.paidTickets}매 × ${won(pick.price)}` : `티켓 ${s.paidTickets}매 · 무료`,
                v: won(s.ticketPaid),
              },
              ...(s.addonPaid > 0 ? [{ k: '굿즈 · 음료', v: won(s.addonPaid) }] : []),
              ...(s.dueCount > 0
                ? [{ k: `입금 확인 전 ${s.dueCount}건`, v: won(s.due), accent: true }]
                : []),
              ...(s.refundedCount > 0 ? [{ k: '환불', v: `${s.refundedCount}건` }] : []),
              { k: '예매', v: `${s.bookings}건 · ${s.tickets}매`, divider: true },
              { k: '입장', v: `${s.entered}명` },
            ]}
          />
          {s.dueCount > 0 && (
            <>
              <div className="s13__gap-14" />
              <Button variant="ghost" block onClick={() => navigate(P.deposits)}>
                입금 관리에서 확인하기
              </Button>
            </>
          )}

          <div className="s13__gap-26" />
          <SectionHeader title="입금 계좌" />
          <div className="lui-card s13__account">
            <div className="s13__account-row">
              <span className="s13__account-main">
                <span className="s13__account-title">
                  {bankReady ? `${bank?.name} ${bank?.account}` : '등록된 계좌가 없습니다'}
                </span>
                <span className="s13__account-sub">
                  {bankReady ? bank?.holder : '예매를 받으려면 계좌를 먼저 등록해 주세요.'}
                </span>
              </span>
              <button
                type="button"
                className="lui-pill lui-pill--lg lui-pill--outline s13__account-go"
                onClick={() => navigate(P.bankAccount)}
              >
                {bankReady ? '변경' : '등록'}
              </button>
            </div>
          </div>

          <div className="s13__gap-14" />
          <p className="s13__notice">
            티켓 값은 예매자가 동아리 계좌로 직접 입금합니다. 위 금액은 운영진이 입금을 확인한
            예매를 더한 값입니다.
          </p>

          {others.length > 0 && (
            <>
              <div className="s13__gap-26" />
              <SectionHeader title="다른 공연" />
              <div className="lui-card s13__others">
                {others.map((x) => (
                  <ListRow
                    key={x.id}
                    title={x.title}
                    sub={dayOf(x.startsAt)}
                    slot={<span className="s13__other-v">{won(settleOf(rows, x.id, x.price).paid)}</span>}
                    chevron
                    onClick={() => setParams({ show: x.id }, { replace: true })}
                  />
                ))}
              </div>
            </>
          )}
          <div className="s13__gap-26" />
        </div>
      </div>
    </Phone>
  )
}

const S13Settlement = () => {
  const { bank, ready: BANK_READY } = useBankAccount()
  const navigate = useNavigate()
  // 요청했는지는 기기에 적어 둡니다 — 화면 상태로만 두면 나갔다 오는 순간
  // 사라져서 같은 돈을 두 번 요청하게 됩니다
  const { at, requested, request, cancel } = useSettleRequest()
  const [asking, setAsking] = useState(false)
  const [taking, setTaking] = useState(false)
  // 적어 둔 694,000원은 멜로딕의 11.22 공연 것입니다 (clubs/owner.ts)
  const demo = useIsDemoClub()

  if (!demo) return <RealSettlement />

  return (
    <Phone>
      <TopBar
        title="정산"
        right={
          <MoreMenu
            items={[
              { label: '입금 관리', to: P.deposits },
              {
                label: '정산 내역 내려받기',
                note: '정산 내역을 엑셀 파일로 저장합니다. 공연이 끝난 뒤 이용할 수 있습니다.',
              },
            ]}
          />
        }
      />
      <div className="lui-body">
        <div className="s13">
          <div className="s13__gap-14" />
          <div className="lui-card s13__show">
            <ListRow
              avatar={<img src={s.show.thumb} alt="" />}
              title={s.show.title}
              sub={s.show.sub}
              chevron
              onClick={() => navigate(P.show('glow'))}
            />
          </div>

          <div className="s13__gap-26" />
          <div className="s13__payout">
            <span className="s13__payout-k">{s.payoutLabel}</span>
            <span className="s13__payout-v">{s.payout}</span>
          </div>

          <div className="s13__gap-14" />
          <SummaryBox items={s.breakdown} />

          <div className="s13__gap-26" />
          <SectionHeader title="금액별 지급 내역" />
          <div className="lui-meters">
            {/* 적어 둔 배분표입니다. 매출도 수수료도 센 값이 아닙니다 —
                공연을 서버에서 읽어 오는 길이 아직 없습니다. */}
            {(DEMO ? s.shares : []).map((row) => (
              <div key={row.k} className="lui-meter">
                <span className="lui-meter__k">{row.k}</span>
                <span className="lui-meter__track">
                  <span
                    className={`lui-meter__fill${row.tone === 'accent' ? ' lui-meter__fill--accent' : ''}${
                      row.tone === 'mute' ? ' lui-meter__fill--mute' : ''
                    }`}
                    style={{ width: `${(row.value / s.totalValue) * 100}%` }}
                  />
                </span>
                <span className="lui-meter__v">{row.value.toLocaleString('ko-KR')}</span>
              </div>
            ))}
          </div>

          <div className="s13__gap-26" />
          <SectionHeader title="입금 계좌" />
          <div className="lui-card s13__account">
            <div className="s13__account-row">
              <span className="s13__account-main">
                <span className="s13__account-title">
                  {BANK_READY ? `${bank?.name} ${bank?.account}` : '등록된 계좌가 없습니다'}
                </span>
                <span className="s13__account-sub">
                  {BANK_READY ? bank?.holder : '정산을 받으려면 계좌를 먼저 등록해 주세요.'}
                </span>
              </span>
              {/* span 이라 눌리지 않았습니다 — 계좌를 바꾸러 갈 길이 없었습니다 */}
              <button
                type="button"
                className="lui-pill lui-pill--lg lui-pill--outline s13__account-go"
                onClick={() => navigate(P.bankAccount)}
              >
                {BANK_READY ? '변경' : '등록'}
              </button>
            </div>
          </div>

          <div className="s13__gap-26" />
          <p className="s13__notice">{s.notice}</p>
        </div>
      </div>

      <div className="lui-bottombar lui-bottombar--stack">
        {requested && at && (
          <p className="s13__asked">
            {whenText(at)}에 요청했습니다 · 확인되면 알림으로 알려 드립니다
          </p>
        )}
        {/* 거두는 길이 없었습니다. 한 번 누르면 「요청했어요」 가 영원히
            박혀서, 계좌를 잘못 적어 두고 요청했으면 고쳐서 다시 보낼 길이
            없었습니다 — 돈이 엉뚱한 곳으로 갑니다 */}
        {requested ? (
          <Button variant="ghost" block onClick={() => setTaking(true)}>
            요청 취소
          </Button>
        ) : (
          <Button block disabled={!BANK_READY} onClick={() => setAsking(true)}>
            정산 요청
          </Button>
        )}
        {!BANK_READY && !requested && (
          <p className="s13__asked">받을 계좌를 먼저 등록해 주세요.</p>
        )}
      </div>

      <Sheet open={asking} title="정산을 요청할까요?" onClose={() => setAsking(false)}>
        <p className="lui-menu__note">
          {s.totalValue.toLocaleString('ko-KR')}원 중 동아리 정산 금액은{' '}
          {s.shares[0].value.toLocaleString('ko-KR')}원입니다.{' '}
          {BANK_READY ? `${bank?.name} ${bank?.account} (${bank?.holder})` : ''} 로 영업일 기준
          3일 안에 입금됩니다.
        </p>
        <div className="s13__pair">
          <Button variant="ghost" onClick={() => setAsking(false)}>
            취소
          </Button>
          <Button
            onClick={() => {
              request()
              setAsking(false)
            }}
          >
            요청하기
          </Button>
        </div>
      </Sheet>

      <Sheet open={taking} title="정산 요청을 취소할까요?" onClose={() => setTaking(false)}>
        <p className="lui-menu__note">
          요청을 취소하면 정산이 중단됩니다. 계좌를 수정한 뒤 다시 요청할 수 있습니다. 이미 입금된 금액은 그대로 유지됩니다.
        </p>
        <div className="s13__pair">
          <Button variant="ghost" onClick={() => setTaking(false)}>
            닫기
          </Button>
          <Button
            variant="danger"
            onClick={() => {
              cancel()
              setTaking(false)
            }}
          >
            요청 취소
          </Button>
        </div>
      </Sheet>
    </Phone>
  )
}

export default S13Settlement
