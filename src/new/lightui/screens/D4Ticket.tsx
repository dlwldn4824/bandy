import { useState, type ReactNode } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import Phone from '../components/Phone.tsx'
import MoreMenu from '../components/MoreMenu.tsx'
import TopBar from '../components/TopBar.tsx'
import TabBar from '../components/TabBar.tsx'
import SectionHeader from '../components/SectionHeader.tsx'
import SummaryBox from '../components/SummaryBox.tsx'
import ListRow from '../components/ListRow.tsx'
import Button from '../components/Button.tsx'
import Icon from '../components/Icon.tsx'
import Sheet from '../components/Sheet.tsx'
import DirectionsSheet from '../components/DirectionsSheet.tsx'
import VenueMap from '../components/VenueMap.tsx'
import { P } from '../paths.ts'
import { getSession } from '../auth/kakao.ts'
import { rememberReturn } from '../auth/returnTo.ts'
import { useGoBack } from '../useGoBack.ts'
import { DEMO } from '../demo.ts'
import { ticketFor, ticketMissing, ticketSignedOut, showLiveFor } from '../../mocks/bandyLight.ts'
import { QR_LOCKED, useTicketState } from '../pay/ticketState.ts'
import PayHere from '../pay/PayHere.tsx'
import { loadMyReservations, useReservation } from '../tickets/reservations.ts'
import CancelBookingSheet from '../tickets/CancelBookingSheet.tsx'
import { usePublicShow } from '../shows/publicShow.ts'
import { useStage } from '../shows/stage.ts'
import EncoreVote from '../shows/EncoreVote.tsx'
import { useMyCrewShows } from '../shows/crew.ts'
import Setlist from '../shows/Setlist.tsx'
import { setlistRows, songCount } from '../shows/setlistRows.ts'
import PendingNotice from '../tickets/PendingNotice.tsx'
import { CANCEL_RULES, cancelBlock } from '../tickets/reservations.ts'
import { isDemoUser } from '../clubs/owner.ts'
import { QRCodeSVG } from 'qrcode.react'
import '../tickets/tickets.css'
import '../shows/crew.css'
import { hostLine } from '../shows/hostLine.ts'
import AddToHome from '../install/AddToHome.tsx'
import PaidPushAsk from '../push/PaidPushAsk.tsx'
import './D4Ticket.css'

/** D4 티켓 · QR 입장 — Figma 186:2 */
// 금액 · 기한을 적지 않습니다 — 환불은 동아리가 직접 하고, 기준도 동아리가 정합니다
const REFUND =
  '환불은 공연을 연 동아리가 직접 보내 드립니다. 환불 기준과 시기는 동아리가 정하니, 공연 안내를 확인하거나 동아리에 문의해 주세요.'

/** 서버가 준 밀리초를 사람이 읽는 글자로. 모르면 빈 글자 */
const whenText = (ms: number) => {
  if (!ms) return ''
  const d = new Date(ms)
  const p = (n: number) => String(n).padStart(2, '0')
  const week = ['일', '월', '화', '수', '목', '금', '토'][d.getDay()]
  return `${p(d.getMonth() + 1)}.${p(d.getDate())} (${week}) ${p(d.getHours())}:${p(d.getMinutes())}`
}

/** 입장이 끝난 티켓은 QR 을 접어 둡니다 — 더 찍을 일이 없고, 아래 앵콜 투표가 가려집니다 */
const QrSlot = ({ folded, children }: { folded: boolean; children: ReactNode }) =>
  folded ? (
    <details className="d4__qr-fold">
      <summary>QR 다시 보기</summary>
      {children}
    </details>
  ) : (
    <>{children}</>
  )

const D4Ticket = () => {
  const navigate = useNavigate()
  const location = useLocation()
  const goBack = useGoBack()
  /*
    주소에 공연이 없을 때 데모 공연으로 떨어지고 있었습니다. 길이
    바뀌거나 주소가 모자라면 조용히 남의(적어 둔) 공연이 열립니다.
    없으면 없다고 해야 합니다.
  */
  const { showId = '' } = useParams()
  // 공연마다 다른 티켓입니다 — 예전에는 어느 티켓을 눌러도 같은 화면이 나왔습니다
  // 적어 둔 티켓은 데모 계정 것입니다 — 진짜 계정에는 없는 티켓입니다
  const t = isDemoUser() ? ticketFor(showId) : null
  /**
   * QR 과 입장 번호는 **돈이 확인된 뒤에만** 엽니다.
   * 예전에는 입금 대기인 티켓에서도 열려서, 입금 안 한 사람이 입구까지
   * 갔다가 거기서 막혔습니다. 막을 거면 집에서 알려 줘야 합니다.
   */
  const { state, canEnter, copy, report } = useTicketState(showId)
  // 순서는 공연마다 다릅니다 — 어느 티켓에서나 멜로딕 11.22 순서가 떴습니다
  const live = showLiveFor(showId)
  const [refund, setRefund] = useState(false)
  const [dirs, setDirs] = useState(false)
  const [cancelling, setCancelling] = useState(false)
  /**
   * 서버에 남은 내 예매.
   *
   * 적어 둔 티켓(`ticketFor`)은 데모 계정 것입니다. 진짜로 예매한 사람의
   * 티켓은 서버에서 옵니다 — 그래서 기기를 바꿔도, 브라우저 기록을 지워도
   * 같은 티켓이 보입니다.
   */
  const { reservation } = useReservation(showId)
  const blocked = cancelBlock(reservation)
  /**
   * 셋리스트. 서버의 공연 문서(`description`) 하나입니다 — 운영진이
   * 「공연 정보 수정」 에 적는 그 칸입니다. 적어 둔 `showLiveFor` 는 데모
   * 공연에만 있어서, 진짜로 예매한 사람에게는 「셋리스트」 자리가 늘
   * 비어 있었습니다.
   */
  const publicShow = usePublicShow(showId)
  const setlist = publicShow.state === 'found' ? setlistRows(publicShow.sale.setlist) : []
  /** 공연장 — 공연 화면과 같은 자료입니다. 티켓에서는 어디로 가야 하는지 볼 길이 없었습니다 */
  const venue =
    publicShow.state === 'found' && publicShow.show.venue
      ? {
          name: publicShow.show.venue,
          address: publicShow.sale.venueAddress ?? '',
          lat: publicShow.sale.venueLat ?? 0,
          lng: publicShow.sale.venueLng ?? 0,
          placeId: publicShow.sale.venuePlaceId ?? '',
          placeName: publicShow.sale.venuePlaceName ?? '',
        }
      : null
  /**
   * 입금 전인 티켓에는 **보낼 곳을 바로 둡니다.**
   *
   * 「입금하고 알려 주세요」 라고만 하고 계좌는 예매 직후 화면에만 있었습니다.
   * 티켓을 다시 연 사람은 어디로 얼마를 보내는지 찾을 수 없었습니다.
   */
  const bank = publicShow.state === 'found' ? publicShow.bank : null
  const price = publicShow.state === 'found' ? publicShow.sale.price : 0
  // 보낼 돈 — 티켓 값 × 매수 + 함께 산 굿즈 · 음료 (서버 amountOf 와 같은 셈)
  const owe = reservation ? price * reservation.headcount + (reservation.addonTotal ?? 0) : 0
  /**
   * 예매한 뒤에 더 담은 굿즈 · 음료. 티켓의 입금 상태와 따로 받습니다 —
   * 확정된 티켓은 그대로 쓰고, 추가분만 보낼 곳을 한 번 더 보여 줍니다.
   */
  const due = reservation?.addonDue ?? 0
  const { open } = useStage(showId, publicShow.state === 'found' ? publicShow.show.at : undefined)
  const canAddGoods =
    publicShow.state === 'found' &&
    publicShow.sale.shop.length > 0 &&
    open &&
    reservation !== null &&
    !reservation.pending &&
    reservation.payState !== 'cancelled'
  /** 굿즈를 더 담으려고 예매를 취소하는 일이 있었습니다 — 취소하는 자리에서 먼저 알립니다 */
  const addHint = canAddGoods && (
    <p className="d4__addhint">
      굿즈 · 음료는 취소 없이 추가할 수 있습니다.
      <button type="button" onClick={() => navigate(P.liveStore(showId))}>
        굿즈 · 음료 추가 구매
      </button>
    </p>
  )
  const [telling, setTelling] = useState(false)
  const [tellMsg, setTellMsg] = useState('')
  const tellPaid = async () => {
    if (telling) return
    setTelling(true)
    setTellMsg('')
    try {
      const r = await report()
      // 내 티켓 목록도 다시 받습니다 — 안 그러면 거기는 「입금 전」 으로 남습니다
      if (r.ok) return void loadMyReservations(true)
      // 누구 예매인지 모를 때는 입금 안내 화면이 그 자리에서 물어봅니다
      if ('need' in r) navigate(P.deposit(showId))
      else setTellMsg(r.why)
    } finally {
      setTelling(false)
    }
  }
  /**
   * 내가 이 공연에 서는 사람인가. 공연진이면 공연 정보 쪽으로 가는 줄을
   * 둡니다 — 관객에게는 셋리스트까지입니다.
   *
   * `event-crew` 를 바로 부르지 않습니다. 관객이 열 때마다 403 이 되는
   * 길을 티켓 화면에 두면, 막는 것이 아니라 그냥 시끄러워집니다.
   */
  const { load: myCrew } = useMyCrewShows()
  const iAmCrew = myCrew.state === 'ready' && myCrew.shows.some((show) => show.id === showId)

  // 없는 티켓이면 없다고 말합니다 — 남의 티켓을 보여 주지 않습니다
  if (!t && !reservation) {
    // 로그인 전이면 「없다」 대신 로그인으로 — 마치면 이 티켓으로 돌아옵니다
    const signedOut = !getSession()
    const missing = signedOut ? ticketSignedOut : ticketMissing
    return (
      <Phone>
        <TopBar title="내 티켓" />
        <div className="lui-body">
          <div className="d4">
            <div className="d4__gap-26" />
            <div className="lui-card d4-missing">
              <p className="d4-missing__title">{missing.title}</p>
              <p className="d4-missing__body">{missing.body}</p>
              {signedOut ? (
                <Button
                  block
                  onClick={() => {
                    rememberReturn(`${location.pathname}${location.search}`)
                    navigate(P.start())
                  }}
                >
                  {missing.cta}
                </Button>
              ) : (
                <Button variant="ghost" onClick={() => navigate(P.tickets)}>
                  {missing.cta}
                </Button>
              )}
            </div>
          </div>
        </div>
        <TabBar active="ticket" />
      </Phone>
    )
  }

  if (!t && reservation) {
    return (
      <Phone>
        <TopBar title="내 티켓" />
        <div className="lui-body">
          <div className="d4">
            <div className="d4__gap-14" />
            <div className="d4__status">
              <span className="lui-pill lui-pill--ink">{copy.pill}</span>
            </div>

            {reservation.pending && (
              <>
                <div className="d4__gap-14" />
                <PendingNotice reservation={reservation} />
              </>
            )}

            {/* 입금을 알린 바로 뒤 — 확인됐는지 보려고 다시 열지 않아도 되게, 여기서 알림을 묻습니다 */}
            {state === 'reported' && !reservation.pending && (
              <>
                <div className="d4__gap-14" />
                <PaidPushAsk />
              </>
            )}

            {state === 'waiting' && !reservation.pending && owe > 0 && bank && (
              <>
                <div className="d4__gap-14" />
                <SectionHeader title="입금할 곳" aside={reservation.clubName || undefined} />
                <PayHere
                  bank={bank}
                  amount={owe}
                  payerName={reservation.name}
                  auto={reservation.autoPay === true}
                />
                <div className="d4__gap-14" />
                <Button disabled={telling} onClick={() => void tellPaid()}>
                  {telling ? '보내는 중' : '입금했습니다'}
                </Button>
                {tellMsg !== '' && (
                  <>
                    <div className="d4__gap-14" />
                    <p className="payhere-msg">{tellMsg}</p>
                  </>
                )}
              </>
            )}

            {due > 0 && bank && state !== 'waiting' && state !== 'cancelled' && state !== 'refunded' && (
              <>
                <div className="d4__gap-14" />
                <SectionHeader title="추가 구매 입금할 곳" aside={reservation.clubName || undefined} />
                <PayHere bank={bank} amount={due} payerName={reservation.name} />
                <div className="d4__gap-14" />
                <p className="d4__guide">추가로 구매한 굿즈 · 음료 금액입니다. 입금하시면 운영진이 확인합니다.</p>
              </>
            )}

            <div className="d4__gap-14" />
            <div className="d4__ticket">
              <div className="d4__ticket-head">
                <span className="d4__ticket-title">{reservation.eventTitle || '예매한 공연'}</span>
                <span className="d4__ticket-sub">{whenText(reservation.startsAt)}</span>
              </div>
              <div className="d4__notch" />
              <div className="d4__ticket-body">
                <QrSlot folded={state === 'entered'}>
                {canEnter && reservation.entryCode ? (
                  /*
                    진짜 QR 입니다. 전에는 `ticket-qr.svg` 한 장을 모든
                    티켓이 보여 줬습니다. 찍어도 뜻이 없는 그림이라
                    입구에서는 결국 이름으로 찾아야 했습니다.

                    안에 든 것은 입장 코드뿐입니다. 예매 번호에는 연락처가
                    들어 있어서 넣을 수 없습니다. 남의 폰 화면을 찍으면
                    그대로 읽힙니다.
                  */
                  <div className="d4__qr">
                    <QRCodeSVG value={reservation.entryCode} size={175} level="M" />
                  </div>
                ) : canEnter ? (
                  /* 코드가 생기기 전에 들어온 예매 — 입구에서 이름으로 찾습니다 */
                  <div className="d4__qr d4__qr--locked">
                    <span className="d4__locked-title">이 티켓에는 QR 이 없습니다</span>
                    <span className="d4__locked-body">입구에서 예매자 이름을 알려 주세요.</span>
                  </div>
                ) : (
                  <div className="d4__qr d4__qr--locked">
                    <span className="d4__locked-title">{QR_LOCKED[state]}</span>
                    {(state === 'cancelled' || state === 'refunded') && (
                      <span className="d4__locked-body">{copy.short}</span>
                    )}
                  </div>
                )}
                </QrSlot>
                <div className="d4__facts">
                  <div className="d4__fact">
                    <span className="d4__fact-k">매수</span>
                    <span className="d4__fact-v">일반 {reservation.headcount}매</span>
                  </div>
                  <div className="d4__fact">
                    <span className="d4__fact-k">예매자</span>
                    <span className="d4__fact-v">{reservation.name}</span>
                  </div>
                  {reservation.clubName && (
                    <div className="d4__fact">
                      <span className="d4__fact-k">공연 동아리</span>
                      <span className="d4__fact-v">
                        {hostLine(
                          reservation.clubName,
                          publicShow.state === 'found' ? publicShow.sale.coHosts : [],
                        )}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="d4__gap-26" />
            {/* 관객은 공유받은 링크로 들어와 홈을 거치지 않습니다 — 티켓을 다시 찾기 쉽게 여기서도 알려 줍니다.
                QR 아래에 둡니다: 입구에서 보여 줄 것이 먼저입니다 */}
            {/* 입금을 알린 뒤에는 위쪽의 알림 안내가 이 자리를 대신합니다 */}
            {!(state === 'reported' && !reservation.pending) && <AddToHome banner ticket />}
            <p className="d4__guide">{copy.guide}</p>

            {venue && (
              <>
                <div className="d4__gap-26" />
                <SectionHeader title="공연장" aside="길찾기" onAside={() => setDirs(true)} />
                <div className="lui-card d4__venue">
                  {venue.lat !== 0 && venue.lng !== 0 && (
                    <VenueMap lat={venue.lat} lng={venue.lng} label={venue.name} onOpen={() => setDirs(true)} />
                  )}
                  <ListRow title={venue.name} sub={venue.address} chevron onClick={() => setDirs(true)} />
                </div>
              </>
            )}

            {/* 운영진이 열어 둔 공연에서, 입장 확인이 끝난 티켓에만 나옵니다.
                입장했는지와 투표가 열렸는지는 서버에 묻습니다 — 이 화면은 QR 을
                찍힌 뒤에도 스스로 새로 읽지 않아서, 여기 값으로 가리면 안 나옵니다.
                입장한 뒤 첫 화면에 들어오도록 티켓 바로 아래에 둡니다 */}
            {canEnter && (
              <EncoreVote showId={showId} name={reservation.name} phone={reservation.phone} />
            )}

            {/* 공연을 연 동아리의 페이지 — 다른 공연 · 소개를 티켓에서 바로 봅니다 */}
            {reservation.clubId && (
              <>
                <div className="d4__gap-14" />
                <Button variant="ghost" block onClick={() => navigate(P.club(reservation.clubId))}>
                  {reservation.clubName ? `${reservation.clubName} 페이지 보기` : '동아리 페이지 보기'}
                </Button>
              </>
            )}

            {/* 함께 산 것과, 예매한 뒤에도 더 살 수 있는 길 */}
            {((reservation.addons ?? []).length > 0 || canAddGoods) && (
              <>
                <div className="d4__gap-26" />
                <SectionHeader title="굿즈 · 음료" aside={due > 0 ? '추가 입금 확인 대기' : undefined} />
                {(reservation.addons ?? []).length > 0 && (
                  <SummaryBox
                    items={(reservation.addons ?? []).map((a) => ({
                      k: a.qty > 1 ? `${a.name} ×${a.qty}` : a.name,
                      v: a.price > 0 ? `${(a.price * a.qty).toLocaleString('ko-KR')}원` : '무료',
                    }))}
                  />
                )}
                {canAddGoods && (
                  <>
                    {(reservation.addons ?? []).length > 0 && <div className="d4__gap-14" />}
                    <Button variant="ghost" block onClick={() => navigate(P.liveStore(showId))}>
                      굿즈 · 음료 추가 구매
                    </Button>
                  </>
                )}
              </>
            )}

            {/* 셋리스트가 아직 안 적힌 공연에는 이 자리를 두지 않습니다 —
                빈 칸을 두면 적혔는데 안 보이는 것으로 읽힙니다 */}
            {setlist.length > 0 && (
              <>
                <div className="d4__gap-26" />
                <SectionHeader title="셋리스트" aside={`${songCount(setlist)}곡`} />
                <Setlist rows={setlist} card />
              </>
            )}

            {iAmCrew && (
              <>
                <div className="d4__gap-14" />
                <Button variant="ghost" block onClick={() => navigate(P.crewShow(showId))}>
                  내가 출연하는 공연 · 시간과 공연장 보기
                </Button>
              </>
            )}

            <div className="d4__gap-26" />
            <SectionHeader title="예매 취소" aside={blocked ? '지금은 취소할 수 없습니다' : '직접 취소할 수 있습니다'} />
            <div className="lui-card" style={{ padding: 16 }}>
              {/* 조건을 먼저 적습니다 — 눌러 보고 나서 막히면 할 수 있는 게 없습니다 */}
              {addHint}
              <ul className="tk-rules">
                {CANCEL_RULES.map((rule) => (
                  <li key={rule}>· {rule}</li>
                ))}
              </ul>
              {blocked && (
                <>
                  <div style={{ height: 12 }} />
                  <p className="tk-blocked">{blocked}</p>
                </>
              )}
              <div style={{ height: 14 }} />
              <Button variant="ghost" block disabled={blocked !== null} onClick={() => setCancelling(true)}>
                예매 취소
              </Button>
            </div>

            <div className="d4__gap-26" />
          </div>
        </div>

        {venue && <DirectionsSheet venue={venue} open={dirs} onClose={() => setDirs(false)} />}
        <CancelBookingSheet
          reservation={reservation}
          open={cancelling}
          onClose={() => setCancelling(false)}
          onCancelled={() => goBack(P.tickets)}
        />
        <TabBar active="ticket" />
      </Phone>
    )
  }

  // 위 두 갈래에서 다 돌려보냈습니다 — 여기 오면 적어 둔 티켓이 있습니다
  if (!t) return null

  return (
    <Phone>
      <TopBar
        title="내 티켓"
        right={
          <MoreMenu
            items={[
              { label: '친구 초대하기', sub: '이 공연 링크 보내기', to: P.invite },
              {
                label: '취소 · 환불',
                danger: true,
                note: REFUND,
              },
            ]}
          />
        }
      />
      <div className="lui-body">
        <div className="d4">
          <div className="d4__gap-14" />
          <div className="d4__status">
            <span className="lui-pill lui-pill--ink">{copy.pill}</span>
            {/* 입장 번호는 확인된 티켓에만 있습니다 */}
            {canEnter && <span className="lui-pill lui-pill--soft">{t.entry}</span>}
          </div>

          <div className="d4__gap-14" />
          <div className="d4__ticket">
            <div className="d4__ticket-head">
              <span className="d4__ticket-title">{t.title}</span>
              <span className="d4__ticket-sub">{t.sub}</span>
            </div>
            <div className="d4__notch" />
            <div className="d4__ticket-body">
              {canEnter ? (
                /* 데모 티켓 — 서버에 없는 예매라 코드도 견본입니다 */
                <div className="d4__qr">
                  <QRCodeSVG value={reservation?.entryCode || 'BANDY-DEMO'} size={175} level="M" />
                </div>
              ) : (
                /* 빈 네모만 두면 고장으로 읽힙니다 — 왜 닫혀 있는지 적습니다 */
                <div className="d4__qr d4__qr--locked">
                  <span className="d4__locked-title">{QR_LOCKED[state]}</span>
                  {(state === 'cancelled' || state === 'refunded') && (
                    <span className="d4__locked-body">{copy.short}</span>
                  )}
                </div>
              )}
              <div className="d4__facts">
                {t.facts.map((f) => (
                  <div key={f.k} className="d4__fact">
                    <span className="d4__fact-k">{f.k}</span>
                    <span className="d4__fact-v">{f.v}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="d4__gap-26" />
          <p className="d4__guide">{canEnter ? t.guide : copy.guide}</p>

          {/* MOCK: 입구 단말이 QR 을 읽으면 서버가 알려 줄 자리입니다.
              붙기 전까지는 이 버튼으로 입장 완료(P3) 를 볼 수 있게 둡니다.
              입장할 수 없는 티켓에는 두지 않습니다 — 막아 둔 걸 옆에서 열어
              주면 막은 적이 없는 것입니다. 진짜 티켓에도 떠 있어서, 관객이 눌러
              입장 완료 화면을 입구에 내밀 수 있었습니다 — 데모에서만 둡니다. */}
          {DEMO && canEnter && (
          <button
            type="button"
            className="d4__demo"
            onClick={() => navigate(P.liveEntered(showId))}
          >
            입장 처리됨 (데모)
          </button>
          )}

          {/* 예매하고 나면 다음으로 궁금한 건 「누가 언제 나오나」 입니다.
              예전에는 화면 맨 아래 작은 글씨 링크뿐이라 아무도 거기까지 안 갔습니다.
              순서가 아직 안 올라온 공연에는 이 블록을 두지 않습니다 — 빈 칸을
              두는 것보다 없는 편이 낫습니다. */}
          {live && live.timeline.length > 0 && (
            <>
              <div className="d4__gap-26" />
              <SectionHeader
                title="공연 정보 · 셋리스트"
                // 입장 줄은 팀이 아닙니다
                aside={`${live.timeline.filter((x) => !x.title.includes('입장')).length}팀`}
                onAside={() => navigate(P.live(showId))}
              />
              <button
                type="button"
                className="lui-card d4-lineup"
                onClick={() => navigate(P.live(showId))}
              >
                <span className="d4-lineup__rows">
                  {live.timeline.slice(0, 3).map((row) => (
                    <span key={row.at} className="d4-lineup__row">
                      <span className="d4-lineup__at">{row.at}</span>
                      <span className="d4-lineup__title">{row.title}</span>
                      <span className="d4-lineup__sub">{row.sub}</span>
                    </span>
                  ))}
                </span>
                <span className="d4-lineup__more">
                  셋리스트와 남은 순서 보기
                  <Icon name="chevron-right" size={15} />
                </span>
              </button>
            </>
          )}

          <div className="d4__gap-26" />
          <SectionHeader title="사전 구매" aside="현장 교환" />
          <div className="lui-card d4__addon">
            <ListRow
              avatar={t.addon.initial}
              title={t.addon.name}
              sub={t.addon.sub}
              slot={<span className="lui-pill lui-pill--soft">{t.addon.state}</span>}
            />
          </div>

          <div className="d4__gap-26" />
          <SummaryBox items={t.payment} />

          {/* 서버에 남은 예매가 있으면 여기서 바로 취소할 수 있습니다 —
              전에는 티켓이 나오면 취소할 길이 아예 없었습니다 */}
          {reservation && (
            <>
              <div className="d4__gap-26" />
              <SectionHeader
                title="예매 취소"
                aside={blocked ? '지금은 취소할 수 없습니다' : '직접 취소할 수 있습니다'}
              />
              <div className="lui-card" style={{ padding: 16 }}>
                {addHint}
                <ul className="tk-rules">
                  {CANCEL_RULES.map((rule) => (
                    <li key={rule}>· {rule}</li>
                  ))}
                </ul>
                {blocked && (
                  <>
                    <div style={{ height: 12 }} />
                    <p className="tk-blocked">{blocked}</p>
                  </>
                )}
                <div style={{ height: 14 }} />
                <Button
                  variant="ghost"
                  block
                  disabled={blocked !== null}
                  onClick={() => setCancelling(true)}
                >
                  예매 취소
                </Button>
              </div>
            </>
          )}

          <div className="d4__gap-26" />
          <div className="d4__links">
            <button type="button" className="d4__link" onClick={() => navigate(P.legal('refund'))}>
              취소 · 환불 규정
            </button>
            <button type="button" className="d4__link" onClick={() => setRefund(true)}>
              이 공연 환불 안내
            </button>
          </div>
        </div>
      </div>

      <Sheet open={refund} title="취소 · 환불" onClose={() => setRefund(false)}>
        <p className="lui-menu__note">{REFUND}</p>
        <Button block onClick={() => setRefund(false)}>
          확인
        </Button>
      </Sheet>

      <DirectionsSheet venue={t.venue} open={dirs} onClose={() => setDirs(false)} />

      <CancelBookingSheet
        reservation={reservation}
        open={cancelling}
        onClose={() => setCancelling(false)}
        onCancelled={() => goBack(P.tickets)}
      />

      <div className="lui-bottombar">
        <Button block onClick={() => setDirs(true)}>
          공연장 길찾기
        </Button>
      </div>
      {/* 문자나 링크로 이 화면에 바로 들어오면 위쪽 뒤로가기 말고는 나갈 길이
          없었습니다. 티켓은 흐름의 중간이 아니라 도착지라 탭바를 둡니다. */}
      <TabBar active="ticket" />
    </Phone>
  )
}

export default D4Ticket
