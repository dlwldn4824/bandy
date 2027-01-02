import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams, useLocation } from 'react-router-dom'
import Phone from '../components/Phone.tsx'
import TopBar from '../components/TopBar.tsx'
import Steps from '../components/Steps.tsx'
import SectionHeader from '../components/SectionHeader.tsx'
import SummaryBox from '../components/SummaryBox.tsx'
import Button from '../components/Button.tsx'
import Sheet from '../components/Sheet.tsx'
import { P } from '../paths.ts'
import { useGoBack } from '../useGoBack.ts'
import { depositGuide as d } from '../../mocks/bandyLight.ts'
import CardPay from '../pay/CardPay.tsx'
import { PAY_CONFIGURED } from '../pay/portone.ts'
import { useTicketState, type TicketResult } from '../pay/ticketState.ts'
import { digitsOf, getPayer, payerReady, type Payer } from '../pay/payer.ts'
import { BANK_UNSET, deadlineFrom, dueText, remainText } from '../pay/deposit.ts'
import { loadMyReservations, useReservation } from '../tickets/reservations.ts'
import CancelBookingSheet from '../tickets/CancelBookingSheet.tsx'
import PendingNotice from '../tickets/PendingNotice.tsx'
import { useThisReservation, type Booked } from '../shows/thisReservation.ts'
import { useStage } from '../shows/stage.ts'
import { usePublicShow } from '../shows/publicShow.ts'
import NotSelling from '../shows/NotSelling.tsx'
import glossSoft from '../assets/gloss-soft-accent.svg'
import glossSpec from '../assets/gloss-spec-accent.svg'
import { copyText } from '../share/share.ts'
import './D3Deposit.css'
import { formatPhone } from '../phone.ts'

/**
 * D3 입금 안내 — Figma 185:2
 *
 * 실제로 쓰는 길은 계좌 복사 → 입금 기한 → 운영진 수동 확인입니다. PG 심사가
 * 끝나지 않아서 그대로 둡니다. 그 아래에 카드 결제를 테스트 모드로만 붙여
 * 뒀습니다 — 화면과 코드는 완성이고 돈은 빠지지 않습니다.
 */
const D3Deposit = () => {
  const navigate = useNavigate()
  const goBack = useGoBack()
  /*
    주소에 공연이 없을 때 데모 공연으로 떨어지고 있었습니다. 길이
    바뀌거나 주소가 모자라면 조용히 남의(적어 둔) 공연이 열립니다.
    없으면 없다고 해야 합니다.
  */
  const { showId = '' } = useParams()
  const [copied, setCopied] = useState<'account' | 'name' | null>(null)
  // 결제 수단 탭. 카드가 준비되기 전에는 탭 자체를 그리지 않습니다 —
  // 고를 게 하나뿐인데 탭을 보여 주면 고를 수 있는 것처럼 보입니다.
  const [pay, setPay] = useState<'transfer' | 'card'>('transfer')
  /**
   * 이 공연이 누구 것이고 언제인지, 그리고 **돈을 어디로 보내는지** —
   * 셋 다 서버에서 옵니다.
   *
   * 계좌는 **공연을 연 동아리**의 것이어야 합니다. 전에는 기기에 적힌
   * 계좌를 보는 사람의 소속으로 찾았는데, 입금 안내를 보는 사람은
   * 예매자입니다. 그래서 두 가지가 같이 났습니다 — 예매자 기기에는 그
   * 동아리 계좌가 없어서 늘 「아직 등록 전」 이었고, 운영진이 남의 공연을
   * 예매하면 **자기 계좌**가 떴습니다. 남의 공연 티켓값이 내 계좌로
   * 들어옵니다.
   *
   * 지금은 공연을 읽을 때 주최 동아리 계좌가 같이 내려옵니다. 예매자는
   * 그 동아리 부원이 아니라 동아리 쪽 길을 부를 수 없어서, 그게 유일한
   * 길입니다.
   */
  const load = usePublicShow(showId)
  const found = load.state === 'found' ? load : null
  const at = found?.show.at
  const { stage, open } = useStage(showId, at)

  const bank = found?.bank ?? null
  const BANK_READY = bank !== null
  /** 누구 계좌인지 — 예매자는 「이 돈이 어디로 가나」 를 알아야 합니다 */
  const hostName = found?.show.clubName ?? ''
  /** 아직 불러오는 중 — 「등록 전」 이라고 단정하지 않습니다 */
  const bankPending = load.state === 'loading'

  /**
   * 이 공연의 내 예매 — 서버에 남은 것입니다.
   *
   * 취소는 이 예매를 서버에서 지워야 합니다. 전에는 기기 안 상태만
   * 「취소함」 으로 바꿨습니다. 관객 화면에서는 취소된 것처럼 보이는데
   * 서버에는 자리가 그대로 잡혀 있어서, 운영진 명단에는 올 사람으로
   * 남아 있었습니다.
   */
  const { reservation } = useReservation(showId)

  /*
    방금 잡은 자리 — **금액과 입금자명이 여기서 갈립니다.**

    전에는 이 화면이 목을 읽었습니다. 34,000원, 입금자명 이지우,
    「멜로딕 단독 공연」. 노을 공연을 예매한 사람이 남의 이름과 남의
    공연 이름을 보고 돈을 보내게 됩니다. 입금 화면에 적힌 숫자가 틀리면
    그 돈은 어디로 갔는지 아무도 모릅니다.

    예매 화면이 넘겨 주고, 새로고침해서 그게 없어지면 서버에서 다시
    찾습니다.
  */
  const passed = (useLocation().state as { reservation?: Booked } | null)?.reservation
  /**
   * 새로고침하면 넘겨받은 것이 사라집니다. 그때는 들고 있는 내 예매를
   * 줍니다 — 저쪽 되찾기는 로그인한 사람만 되는데, **로그인 없이 예매한
   * 사람도 금액과 입금자명을 봐야 합니다.**
   *
   * 서버에 못 올린 사본은 주지 않습니다. 예매번호는 서버가 매기는
   * 것이라, 사본 id 를 잘라 적으면 **없는 예매번호**가 그럴듯하게
   * 뜹니다. 그때는 금액 자리를 비워 두고 위쪽에서 왜 비었는지 말합니다.
   */
  const onServer = reservation && !reservation.pending ? reservation : undefined
  const booked = useThisReservation(showId, passed?.id?.startsWith('device:') ? onServer : passed ?? onServer)
  const [cancelling, setCancelling] = useState(false)
  /**
   * 「입금했어요」 는 **보냈다고 알리는 것**이지 확인이 아닙니다.
   * 예전에는 누르면 바로 「입금 확인됨」 티켓이 나왔습니다 — 운영진이 통장을
   * 보기도 전에요.
   */
  const { state, report, cancel } = useTicketState(showId)
  const reported = state === 'reported'
  /**
   * 「보냈어요」 는 서버로 갑니다 — 그래야 운영진 목록에 「입금 신고」 가
   * 뜹니다. 서버는 예매를 **이름 + 연락처**로 찾는데, 로그인 없이도
   * 예매되는 길이 있어서 그 둘을 모를 수가 있습니다. 그러면 **그 자리에서
   * 물어봅니다** — 밴디에는 문의할 창구가 없으니, 막아 두면 거기서 끝입니다.
   */
  const [ask, setAsk] = useState<null | 'report' | 'cancel'>(null)
  const [who, setWho] = useState<Payer>(() => getPayer(showId) ?? { name: '', phone: '' })
  const [msg, setMsg] = useState('')
  const [sending, setSending] = useState(false)

  const after = (
    r: TicketResult,
    intent: 'report' | 'cancel',
    /** 사람이 이름을 직접 적어 넣고 누른 것인가 */
    asked: boolean,
    go: () => void,
  ) => {
    if (r.ok) {
      setAsk(null)
      setMsg(r.local === true ? '직접 입력한 공연이라 이 기기에만 저장됩니다.' : '')
      go()
      return
    }
    if ('need' in r) {
      // 누구 예매인지 모르면(또는 못 찾으면) 물어봅니다 — 하려던 일을 그대로
      setAsk(intent)
      /*
        적어 넣고도 못 찾았으면 같은 말을 또 하면 안 됩니다. 몇 번을 적어도
        없는 예매는 안 생기니, 여기서 할 수 있는 일을 말해 줘야 합니다.
      */
      setMsg(
        asked
          ? '입력한 이름과 번호로 예매한 내역이 없습니다. 다른 이름으로 예매했는지 확인하시거나, 공연 화면에서 새로 예매해 주세요.'
          : '예매할 때 입력한 이름과 연락처를 입력해 주세요.',
      )
      return
    }
    setMsg(r.why)
  }

  /**
   * 누구 예매인지.
   *
   * 서버가 찾아 준 예매가 있으면 **그 이름이 맞습니다** — 로그인 별명과
   * 다른 이름으로 샀을 수 있으니 찾아 준 쪽을 먼저 씁니다. 번호는 기기에
   * 적어 둔 것(또는 로그인 정보)에서 옵니다.
   */
  const knownName = booked.pending ? '' : booked.depositorName
  const payerNow = (): Payer | undefined => {
    const saved = getPayer(showId)
    if (!saved) return undefined
    return knownName ? { name: knownName, phone: saved.phone } : saved
  }

  // 물어볼 때는 아는 이름을 미리 채워 둡니다
  useEffect(() => {
    if (knownName) setWho((now) => (now.name ? now : { ...now, name: knownName }))
  }, [knownName])

  const sendReport = async (payer?: Payer, asked = false) => {
    if (sending) return
    setSending(true)
    setMsg('')
    try {
      const sent = await report(payer ?? payerNow())
      // 내 티켓 목록은 따로 들고 있어서, 다시 받지 않으면 「입금 전」 으로 남습니다
      if (sent.ok) void loadMyReservations(true)
      after(sent, 'report', asked, () => goBack(P.ticket(showId)))
    } finally {
      setSending(false)
    }
  }

  const sendCancel = async (payer?: Payer, asked = false) => {
    if (sending) return
    setSending(true)
    setMsg('')
    try {
      after(await cancel(payer ?? payerNow()), 'cancel', asked, () => goBack(P.show(showId)))
    } finally {
      setSending(false)
    }
  }

  // 기한은 화면을 연 시각에서 계산하고, 남은 시간은 1초마다 다시 셉니다.
  // 적어 둔 「23:41:02」 는 어제 봐도 오늘 봐도 23:41:02 였습니다.
  const due = useMemo(() => deadlineFrom(), [])

  const copy = async (what: 'account' | 'name', text: string) => {
    if (!(await copyText(text))) return
    setCopied(what)
    window.setTimeout(() => setCopied(null), 1500)
  }

  // 파는 중이 아니면 돈 받는 화면을 열지 않습니다 (D2Book 과 같은 까닭)
  if (!open && stage !== 'selling') return <NotSelling showId={showId} stage={stage} />

  return (
    <Phone>
      <TopBar back={P.show(showId)} title="입금 안내" />
      <div className="lui-body">
        <div className="d3">
          <Steps current={3} />

          {/* 서버에 못 올린 예매는 그렇다고 적습니다 — 입금 안내만 띄워
              두면 돈까지 보내고도 명단에 없습니다 */}
          {reservation?.pending && (
            <>
              <div className="d3__gap" />
              <PendingNotice reservation={reservation} />
            </>
          )}

          {PAY_CONFIGURED && (
            <div className="d3-pay" role="tablist" aria-label="결제 수단">
              <button
                type="button"
                role="tab"
                aria-selected={pay === 'transfer'}
                className={`d3-pay__tab${pay === 'transfer' ? ' d3-pay__tab--on' : ''}`}
                onClick={() => setPay('transfer')}
              >
                계좌이체
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={pay === 'card'}
                className={`d3-pay__tab${pay === 'card' ? ' d3-pay__tab--on' : ''}`}
                onClick={() => setPay('card')}
              >
                카드 결제
              </button>
            </div>
          )}

          {/* 규칙 6 — 핵심 강조 카드라서 글로스를 씁니다 */}
          <div className="lui-banner">
            <span className="lui-gloss lui-gloss--soft" aria-hidden>
              <img src={glossSoft} alt="" />
            </span>
            <span className="lui-gloss lui-gloss--spec" aria-hidden>
              <img src={glossSpec} alt="" />
            </span>
            <p className="lui-banner__title">
              {reported ? '입금 확인 중' : '아래 계좌로 입금해 주세요'}
            </p>
            <p className="lui-banner__body">
              {dueText(due)}
              <br />
              남은 시간{' '}
              <Remain due={due} />
            </p>
          </div>

          {/* 못 올렸으면 그 까닭을 그 자리에서 — 조용히 삼키지 않습니다 */}
          {msg !== '' && <p className="d3__msg">{msg}</p>}

          <div className="d3__amount">
            <span className="d3__amount-label">보내실 금액</span>
            <span className="d3__amount-value">{booked.amount}</span>
          </div>

          {/* 금액이 「—」 인 채로 두지 않습니다 — 왜 비었는지 모르면
              그럴듯한 숫자를 스스로 지어내서 보냅니다 */}
          {booked.pending && (
            <p className="d3__pending">
              예매 내역을 찾고 있습니다. 금액이 보이지 않으면 예매 화면에서 다시 들어와 주세요.
            </p>
          )}

          {/* 계좌가 등록돼 있을 때만 숫자를 그립니다. 없으면 지어내지 않고
              「아직 등록 전」 이라고 말합니다 — 그럴듯한 번호를 띄워 두면
              누군가는 그리로 보냅니다. */}
          {pay === 'transfer' && BANK_READY && (
          <>
          {/* 어디로 가는 돈인지 적습니다. 공연을 연 동아리 계좌입니다 */}
          <SectionHeader title="입금할 곳" aside={hostName || undefined} />
          <div className="lui-card d3__account">
            <div className="d3__row">
              <span className="d3__k">은행</span>
              <span className="d3__v">{bank?.name}</span>
            </div>
            <div className="d3__row">
              <span className="d3__k">계좌번호</span>
              <span className="d3__v">{bank?.account}</span>
            </div>
            <div className="d3__row">
              <span className="d3__k">예금주</span>
              <span className="d3__v">{bank?.holder}</span>
            </div>
            <div className="d3__row">
              <span className="d3__k">입금자명</span>
              <span className="d3__v d3__v--accent">{booked.depositorName}</span>
            </div>
            <div className="d3__spacer" />
            <div className="d3__copy">
              <Button variant="ghost" onClick={() => copy('account', bank?.account ?? '')}>
                {copied === 'account' ? '복사했습니다' : '계좌 복사'}
              </Button>
              <Button variant="ghost" onClick={() => copy('name', booked.depositorName)}>
                {copied === 'name' ? '복사했습니다' : '입금자명 복사'}
              </Button>
            </div>
          </div>
          </>
          )}

          {/* 계좌를 아직 못 받았을 때와 등록 전인 때는 다릅니다. 불러오는
              중에 「등록 전」 이라고 하면, 멀쩡히 등록된 계좌를 두고
              예매자가 이 화면을 떠납니다. */}
          {pay === 'transfer' && !BANK_READY && (
            <div className="lui-card d3__unset">
              <p className="d3__unset-title">
                {bankPending ? '입금 계좌를 불러오고 있습니다' : BANK_UNSET.title}
              </p>
              <p className="d3__unset-body">
                {bankPending ? '잠시만 기다려 주세요.' : BANK_UNSET.body}
              </p>
            </div>
          )}

          {/* 카드 탭을 골랐을 때. 키가 없으면 탭도 이 자리도 없습니다 —
              눌러도 아무 일이 없는 버튼이 스토어 빌드에 들어가면 미완성으로
              반려됩니다 (Apple 2.1). */}
          {PAY_CONFIGURED && pay === 'card' && (
            <>
              <div className="d3__gap" />
              <CardPay
                amount={booked.amountValue}
                orderName={booked.title}
                onPaid={() => goBack(P.ticket(showId))}
              />
            </>
          )}

          <div className="d3__gap" />
          {/* 적어 둔 예매번호가 아니라 서버가 받은 예매입니다 */}
          <SectionHeader title="예매 내역" aside={booked.bookingNo} />
          <SummaryBox items={booked.detail} />

          <div className="d3__gap" />
          <button type="button" className="d3__refund" onClick={() => navigate(P.legal('refund'))}>
            취소 · 환불 규정 보기
          </button>

          <div className="d3__gap" />
          <p className="d3__notes">
            {d.notes.map((n) => (
              <span key={n}>
                {n}
                <br />
              </span>
            ))}
          </p>
        </div>
      </div>

      <div className="lui-bottombar d3__bottom">
        {/* 규칙 1 — 보조 동작(예매 취소)은 외곽선 */}
        <Button variant="ghost" onClick={() => setCancelling(true)}>
          예매 취소
        </Button>
        {/* 막는 까닭이 둘입니다 — 보낼 계좌가 없는 것과, 이미 알린 것.
            같은 버튼이라도 이유가 다르니 글자를 달리 적습니다 */}
        {pay === 'transfer' && (
          <Button
            // 예매를 못 찾았으면 알릴 것도 없습니다 — 금액이 「—」 인 채로
            // 누르면 운영진은 뭘 확인해야 할지 모릅니다
            disabled={!BANK_READY || reported || sending || booked.pending}
            onClick={() => void sendReport()}
          >
            {reported ? '확인 중' : sending ? '보내는 중' : '입금했습니다'}
          </Button>
        )}
      </div>
      <CancelBookingSheet
        reservation={reservation}
        open={cancelling}
        onClose={() => setCancelling(false)}
        onCancelled={() => goBack(P.show(showId))}
      />
      {/* 서버가 예매를 못 찾았을 때 — 막지 않고 그 자리에서 묻습니다 */}
      <Sheet open={ask !== null} title="누구 이름으로 예매했나요?" onClose={() => setAsk(null)}>
        <p className="lui-menu__note">
          {msg !== ''
            ? msg
            : '예매할 때 입력한 이름과 연락처를 입력해 주세요.'}
        </p>
        <label className="lui-field">
          <span className="lui-field__label">예매자 이름</span>
          <input
            className="lui-input"
            value={who.name}
            onChange={(ev) => setWho({ ...who, name: ev.target.value })}
            placeholder="예매할 때 입력한 이름"
            maxLength={20}
            autoComplete="name"
          />
        </label>
        <label className="lui-field">
          <span className="lui-field__label">연락처</span>
          <input
            className="lui-input"
            type="tel"
            value={formatPhone(who.phone)}
            onChange={(ev) => setWho({ ...who, phone: digitsOf(ev.target.value) })}
            placeholder="010-0000-0000"
            inputMode="numeric"
            maxLength={13}
            autoComplete="tel"
          />
        </label>
        <div className="d3__pair">
          <Button variant="ghost" onClick={() => setAsk(null)}>
            그만두기
          </Button>
          <Button
            disabled={!payerReady(who) || sending}
            onClick={() => void (ask === 'cancel' ? sendCancel(who, true) : sendReport(who, true))}
          >
            {ask === 'cancel' ? '예매 취소' : '입금했습니다'}
          </Button>
        </div>
      </Sheet>
    </Phone>
  )
}

export default D3Deposit

/*
  남은 시간만 1초마다 다시 그립니다. 전에는 1초마다 입금 화면 전체(계좌 ·
  입금자 · 버튼)가 다시 그려졌고, 탭이 가려져도 계속 돌았습니다. 가려지면
  멈추고 돌아오면 바로 맞춥니다.
*/
function Remain({ due }: { due: Date }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    let id = 0
    const start = () => {
      window.clearInterval(id)
      setNow(Date.now())
      id = window.setInterval(() => setNow(Date.now()), 1000)
    }
    const onVisible = () => (document.visibilityState === 'visible' ? start() : window.clearInterval(id))
    start()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.clearInterval(id)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [])
  return <span className="lui-banner__strong">{remainText(due.getTime() - now)}</span>
}
