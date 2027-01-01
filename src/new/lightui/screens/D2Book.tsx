import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import Phone from '../components/Phone.tsx'
import TopBar from '../components/TopBar.tsx'
import Steps from '../components/Steps.tsx'
import Stepper from '../components/Stepper.tsx'
import SectionHeader from '../components/SectionHeader.tsx'
import SummaryBox from '../components/SummaryBox.tsx'
import Button from '../components/Button.tsx'
import { P } from '../paths.ts'
import { useGoBack } from '../useGoBack.ts'
import { getSession, pullProfile, saveSession } from '../auth/kakao.ts'
import { callJoins, hasAuthToken } from '../auth/bandyApi.ts'
import { getMembership } from '../auth/membership.ts'
import { looksLikeRealName, looksLikeRealPhone, reserve, reserveFailMessage, useReservation } from '../tickets/reservations.ts'
import { addMore, BOOK_MAX } from '../tickets/addMore.ts'
import { booking } from '../../mocks/bandyLight.ts'

import { useStage } from '../shows/stage.ts'
import { usePublicShow } from '../shows/publicShow.ts'
import { showFacts } from '../shows/showFacts.ts'
import NotSelling from '../shows/NotSelling.tsx'
import './D2Book.css'
import { track } from '../analytics.ts'
import { JoinApiError } from '../auth/bandyApi.ts'
import { formatPhone } from '../phone.ts'

const won = (n: number) => `${n.toLocaleString('ko-KR')}원`

const DAY = ['일', '월', '화', '수', '목', '금', '토']

/** `YYYY-MM-DDTHH:mm` 를 `11.22 (일) 19:00` 으로 */
function whenFrom(at: string): string {
  if (!at) return ''
  const d = new Date(at)
  if (Number.isNaN(d.getTime())) return ''
  const p = (n: number) => String(n).padStart(2, '0')
  return `${p(d.getMonth() + 1)}.${p(d.getDate())} (${DAY[d.getDay()]}) ${p(d.getHours())}:${p(d.getMinutes())}`
}

/** D2 예매 · 매수와 옵션 — Figma 184:2 */
const D2Book = () => {
  const navigate = useNavigate()
  const goBack = useGoBack()
  /*
    주소에 공연이 없을 때 데모 공연으로 떨어지고 있었습니다. 길이
    바뀌거나 주소가 모자라면 조용히 남의(적어 둔) 공연이 열립니다.
    없으면 없다고 해야 합니다.
  */
  const { showId = '' } = useParams()

  /**
   * 파는 중인 공연만 예매를 받습니다.
   *
   * D1 의 아래 버튼은 단계를 보고 잠기는데, 여기는 보지 않았습니다. 버튼을
   * 잠그는 것으로는 모자랍니다 — 링크·초대장·북마크는 버튼을 거치지 않고
   * 이 주소로 바로 들어옵니다. 어제 끝난 공연이 끝까지 팔리고 있었습니다.
   */
  const { at } = showFacts(showId)
  const { stage, open } = useStage(showId, at)

  /*
    가격은 **그 공연 것**을 씁니다.

    전에는 목에서 읽었습니다. 공연이 뭐든 15,000원에 수수료가 붙었고,
    무료 공연에도 그렇게 떴습니다. 돈을 받는 화면에 적힌 숫자가 공연과
    다르면 그건 그냥 틀린 것입니다.

    굿즈 · 음료도 그 공연의 판매 목록(운영진이 「굿즈 · 음료」 에 적은 것)을
    씁니다. 다 나간 것(수량 0)은 빼고, 값은 서버가 다시 셉니다.
  */
  const load = usePublicShow(showId)
  const unitPrice = load.state === 'found' ? load.sale.price : 0
  const seatsLeft = load.state === 'found' ? load.sale.seatsLeft : null

  /*
    이미 살아 있는 내 예매. 있으면 이 화면은 **그 위에 더합니다** — 서버는 다시 보낸
    매수로 갈아 끼우기 때문에, 고른 매수만 보내면 1매 + 1매가 1매로 남았습니다(addMore.ts).
  */
  const { reservation: mineBooked } = useReservation(showId)
  const had =
    mineBooked && !mineBooked.pending && mineBooked.payState !== 'cancelled' && mineBooked.payState !== 'refunded'
      ? mineBooked
      : null
  const hadTickets = had?.headcount ?? 0
  const hadQty = (id: string) => had?.addons?.find((a) => a.id === id)?.qty ?? 0
  // 입금을 알렸거나 확인된 예매인가 — 그 돈은 다시 받지 않습니다
  const hadPaid = !!had && had.payState !== 'waiting'

  // 공연을 만든 쪽이 판매 목록에 올린 것만 팝니다
  const offered = (load.state === 'found' ? load.sale.shop : [])
    .filter((item) => item.stock !== 0)
    .map((item) => ({
      id: item.id,
      name: item.name,
      price: item.price,
      sub: `${item.kind === 'drink' ? '음료' : '굿즈'} · ${item.price > 0 ? won(item.price) : '무료'}`,
      // 한 예매에 10개까지(이미 담은 것 포함), 준비한 수량을 적었으면 그 안에서
      max: Math.max(0, Math.min(BOOK_MAX - hadQty(item.id), item.stock ?? BOOK_MAX)),
    }))

  const [tickets, setTickets] = useState(booking.initialTickets)
  // 아무것도 안 담긴 상태에서 시작합니다
  const [addons, setAddons] = useState<Record<string, number>>({})

  // 로그인해 두었으면 이름과 연락처를 채워 둡니다
  const saved = getSession()
  const [name, setName] = useState(String(saved?.realName || '').trim())
  /*
    예매자 이름은 계정의 실명입니다(서버도 그 값만 씁니다). 이 기기에 없을 수
    있어 서버에서 한 번 더 받아 옵니다. 계정에 실명이 있으면 잠그고(프로필에서
    고침), 없으면 여기서 적게 하고 예매 전에 계정에 저장합니다.
  */
  const [accountName, setAccountName] = useState(String(saved?.realName || '').trim())
  const locked = looksLikeRealName(accountName)
  useEffect(() => {
    if (!hasAuthToken()) return
    let alive = true
    void pullProfile()
      .then((u) => {
        const real = String(u?.realName || '').trim()
        if (!alive || !real) return
        setAccountName(real)
        setName(real)
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [])
  const [phone, setPhone] = useState(formatPhone(saved?.phone ?? ''))
  const [tried, setTried] = useState(false)
  /**
   * 보내는 중에는 버튼을 잠급니다. 돈이 걸린 자리라 두 번 눌러
   * 두 건이 들어가면 운영진이 통장을 보고 사람을 찾아야 합니다.
   * (서버도 한 공연 · 한 연락처 = 한 예약으로 받지만, 눌러도 아무
   * 반응이 없으면 관객은 한 번 더 누릅니다.)
   */
  const [sending, setSending] = useState(false)
  const [failed, setFailed] = useState('')

  // 입금자를 못 찾으면 자리를 확정할 수 없어서, 둘은 반드시 받습니다
  const digits = phone.replace(/\D/g, '')
  // 실명처럼 보여야 합니다 — 「y」 「이름 없음」 은 운영진이 누구인지 찾을 수 없습니다
  const nameOk = looksLikeRealName(name)
  const phoneOk = looksLikeRealPhone(digits)
  const ready = nameOk && phoneOk
  useEffect(() => {
    track('book_view', { showId })
  }, [showId])

  const ticketTotal = tickets * unitPrice
  const addonTotal = offered.reduce((sum, a) => sum + a.price * (addons[a.id] ?? 0), 0)
  /*
    예매 수수료는 받지 않습니다. 시안의 「장당 500원」 을 여기서만 더하고 있어서,
    이 화면은 5,500원을 보내라고 하고 티켓 · 입금 관리 · 자동 확인은 5,000원을
    기다렸습니다. 서버에 수수료 칸이 생기기 전에는 어느 화면도 더하지 않습니다.
  */
  // 아직 입금 전인 예매에 더하면, 보낼 돈은 먼저 것까지 합친 금액입니다
  const hadOwed = had && !hadPaid ? hadTickets * unitPrice + (had.addons ?? []).reduce((sum, a) => sum + a.price * a.qty, 0) : 0
  const total = hadOwed + ticketTotal + addonTotal
  /*
    무료 공연 — 서버가 예매하는 순간 확정합니다(선착순). 보낼 돈이 없으니
    입금자명 칸 · 「계좌 받기」 를 두지 않고, 예매하면 바로 티켓으로 갑니다.
  */
  const free = load.state === 'found' && total === 0

  /*
    머리글도 **그 공연 것**을 씁니다.

    전에는 목에서 읽었습니다. 노을 Encore. 를 예매하는 사람에게
    「멜로딕 단독 공연 · 라디오가가」 가 떴습니다. 예매하려는 공연의
    이름이 틀리면 뭘 사는지 모르고 사는 것입니다.
  */
  const show = load.state === 'found' ? load.show : null
  const headTitle = show ? show.title || show.clubName : ''
  const headSub = show ? [whenFrom(show.at), show.venue].filter(Boolean).join(' · ') : ''
  const headPoster = show?.poster ?? ''

  // 자리를 정해 둔 공연만 남은 수를 말합니다 (capacity 가 0 이면 무제한)
  // 한 번에 받는 매수는 서버가 정한 10장까지, 자리가 정해진 공연이면 남은 자리까지
  const ticketMax = Math.max(1, Math.min(BOOK_MAX - hadTickets, seatsLeft ?? BOOK_MAX))
  /*
    더할 수 없는 예매 — 누르기 전에 말합니다. 입금을 알렸거나 확인된 예매는 서버가
    금액이 바뀌는 고침을 받지 않습니다(paid_locked). 다 적고 누른 뒤에야 알면 늦습니다.
  */
  const cannotAdd = !had
    ? ''
    : hadPaid && (unitPrice > 0 || (had.dueAddons?.length ?? 0) > 0)
      ? '입금을 알렸거나 확인된 예매는 매수를 늘릴 수 없습니다. 더 필요하시면 운영진에게 문의해 주세요.'
      : hadTickets >= BOOK_MAX
        ? `한 번에 ${BOOK_MAX}매까지 예매할 수 있습니다.`
        : ''
  const seatNote =
    seatsLeft === null ? '' : seatsLeft > 0 ? `${seatsLeft}석 남았습니다` : '매진됐습니다'

  if (!open && stage !== 'selling') return <NotSelling showId={showId} stage={stage} />

  return (
    <Phone>
      <TopBar back={P.show(showId)} title="예매" />
      <div className="lui-body">
        <div className="d2">
          <Steps current={1} />

          <div className="lui-card d2__show">
            <div className="d2__show-row">
              {/* 포스터가 없으면 남의 포스터를 끌어오지 않습니다 — 빈 자리로 둡니다 */}
              {headPoster ? (
                <img className="d2__thumb" src={headPoster} alt="" />
              ) : (
                <div className="d2__thumb d2__thumb--none" />
              )}
              <div className="d2__show-main">
                <span className="d2__show-title">{headTitle}</span>
                <span className="d2__show-sub">{headSub}</span>
              </div>
            </div>
          </div>

          <div className="d2__gap" />
          {/* 자리를 정해 둔 공연이면 몇 자리 남았는지 여기서 말합니다 —
              다 고르고 누른 뒤에 「찼어요」 가 뜨면 늦습니다 */}
          {/*
            「1인 최대 4매」 가 늘 떠 있었습니다. 운영진이 정한 적 없는, 견본에
            적힌 4였습니다. 정하지 않은 제한은 말하지 않습니다.
          */}
          <SectionHeader title={had ? '추가 매수' : '매수'} aside={seatNote || undefined} />
          {had && <p className="d2__hint d2__had">이미 {hadTickets}매 예매하셨습니다. 추가할 매수를 선택해 주세요.</p>}
          <div className="lui-card d2__option">
            <div className="d2__opt-row">
              <div className="d2__opt-main">
                <span className="d2__opt-name">{booking.ticket.name}</span>
                <span className="d2__opt-sub">{unitPrice > 0 ? won(unitPrice) : '무료'}</span>
              </div>
              <Stepper
                value={tickets}
                min={1}
                max={ticketMax}
                onChange={setTickets}
                label="티켓"
              />
            </div>
          </div>

          {/* 동아리가 넣은 것이 없으면 칸 자체를 안 그립니다 */}
          {offered.length > 0 && (
            <>
            <div className="d2__gap" />
            <SectionHeader title="사전 구매" />
            <div className="lui-card d2__option d2__option--multi">
              {offered.map((a, i) => (
                <div key={a.id} style={{ display: 'contents' }}>
                  {i > 0 && <span className="d2__opt-line" />}
                  <div className="d2__opt-row">
                    <div className="d2__opt-main">
                      <span className="d2__opt-name">{a.name}</span>
                      <span className="d2__opt-sub">{a.sub}</span>
                    </div>
                    <Stepper
                      value={addons[a.id] ?? 0}
                      min={0}
                      /* 몇 개까지 팔지도 공연자가 정합니다 */
                      max={a.max}
                      onChange={(n) => setAddons((prev) => ({ ...prev, [a.id]: n }))}
                      label={a.name}
                    />
                  </div>
                </div>
              ))}
            </div>
            </>
          )}

          <div className="d2__gap" />
          <SectionHeader title="예매자 정보" aside={free ? '예매하면 바로 확정됩니다' : '입금자명으로 확인합니다'} />
          <div className="d2__fields">
            <label className="lui-field">
              <span className="lui-field__label">{booking.buyer.nameLabel}</span>
              <input
                className={`lui-input${tried && !nameOk ? ' lui-input--bad' : ''}`}
                value={name}
                readOnly={locked}
                onChange={(e) => setName(e.target.value)}
                placeholder="실명을 입력해주세요"
                autoComplete="name"
                maxLength={20}
              />
              <span className="d2__hint">
                {locked ? '계정의 실명입니다. 마이 › 프로필에서 바꿀 수 있습니다.' : '처음 한 번만 입력하면 계정에 저장됩니다.'}
              </span>
            </label>
            <label className="lui-field">
              <span className="lui-field__label">{booking.buyer.phoneLabel}</span>
              <input
                className={`lui-input${tried && !phoneOk ? ' lui-input--bad' : ''}`}
                type="tel"
                inputMode="numeric"
                maxLength={13}
                value={phone}
                onChange={(e) => setPhone(formatPhone(e.target.value))}
                placeholder={booking.buyer.phonePlaceholder}
                autoComplete="tel"
              />
            </label>
            {/*
              「입금자명 (다를 경우)」 칸이 있었는데 적은 값이 서버로 가지 않았습니다.
              운영진 명단과 자동 확인은 위 이름으로 돈을 찾습니다 — 다른 이름으로
              보내도 된다고 말해 두면 그 입금은 아무도 못 찾습니다. 칸을 뺐습니다.
            */}
            {!free && <p className="d2__hint">입금하실 때 위 이름 그대로 보내 주세요.</p>}
            {tried && !ready && (
              <p className="d2__bad" role="alert">
                {!nameOk
                  ? '실명을 입력해 주세요. 한 글자나 「이름 없음」 같은 이름으로는 예매할 수 없습니다.'
                  : !phoneOk && digits.length >= 10
                  ? '실제 쓰는 휴대폰 번호를 입력해 주세요. 010-0000-0000 같은 번호는 쓸 수 없습니다.'
                  : free
                    ? '이름과 연락처를 입력해 주세요. 입장 확인에 쓰입니다.'
                    : booking.buyerRequired}
              </p>
            )}
          </div>

          <div className="d2__gap" />
          <SummaryBox
            items={[
              // 먼저 한 예매가 입금 전이면 그 금액도 같이 보내야 해서 따로 적습니다
              ...(hadOwed > 0 ? [{ k: `이미 예매한 ${hadTickets}매${(had?.addons?.length ?? 0) > 0 ? ' · 굿즈' : ''}`, v: won(hadOwed) }] : []),
              { k: `${had ? '추가 ' : ''}티켓 ${tickets}매`, v: won(ticketTotal) },
              ...offered
                .filter((a) => (addons[a.id] ?? 0) > 0)
                .map((a) => ({
                  k: `${a.name}${(addons[a.id] ?? 0) > 1 ? ` ×${addons[a.id]}` : ''}`,
                  v: won(a.price * (addons[a.id] ?? 0)),
                })),
              { k: '결제 금액', v: free ? '무료' : won(total), total: true, accent: true, divider: true },
            ]}
          />
        </div>
      </div>

      <div className="lui-bottombar lui-bottombar--stack">
        {/* 막힌 까닭은 그 자리에서 — 자리가 찼는지, 마감됐는지, 서버가
            안 받았는지를 말해 줘야 다음에 할 일이 생깁니다 */}
        {(cannotAdd || failed) && (
          <p className="d2__failed" role="alert">
            {cannotAdd || failed}
          </p>
        )}
        <Button
          block
          disabled={sending || cannotAdd !== ''}
          onClick={() => {
            if (!ready) {
              setTried(true)
              track('book_blocked', { showId, missing: [!nameOk && 'name', !phoneOk && 'phone'].filter(Boolean) as string[] })
              return
            }
            track('book_try', { showId })
            setFailed('')
            setSending(true)
            /**
             * 예매를 **서버에 남깁니다.**
             *
             * 전에는 여기서 계좌 화면으로 넘어가기만 했습니다. 관객 화면에는
             * 「예매했다」 고 떴는데 서버에는 아무것도 없어서, 운영진이 명단을
             * 열면 비어 있었습니다. 공연 날 입구에서야 알게 되는 빈 칸입니다.
             *
             * 로그인은 안 봅니다 — 이름과 번호로 자리를 잡습니다. 그래야
             * 포스터에 적은 「계정 없이 예매」 가 말이 됩니다.
             *
             * 부르는 자리를 `tickets/reservations.ts` 에 둡니다. 거기가
             * 서버에 못 걸었을 때 기기 사본을 만들고(그리고 **올라간 척하지
             * 않고**), 같은 예매를 두 번 보내지 않게 막는 자리입니다.
             */
            // 계정에 실명이 없었으면 적은 실명을 먼저 계정에 저장합니다 — 서버는 계정 실명으로 예매합니다
            const realName = name.trim()
            const nameSaved = locked
              ? Promise.resolve()
              : callJoins('me-save', { realName }).then(() => {
                  if (saved) saveSession({ ...saved, realName })
                  setAccountName(realName)
                })
            void nameSaved.then(() => reserve({
              eventId: showId,
              name: name.trim(),
              phone,
              // 이미 한 예매가 있으면 그 위에 더한 값 — 값(가격)은 보내지 않습니다. 서버가 공연의 값으로 셉니다
              ...addMore(
                had,
                tickets,
                offered.filter((o) => (addons[o.id] ?? 0) > 0).map((o) => ({ id: o.id, qty: addons[o.id] ?? 0 })),
              ),
              // 교류로 들어온 관객인지 세는 값입니다 (관객이 든 동아리)
              sourceClubId: getMembership()?.clubId ?? '',
              eventTitle: show?.title ?? '',
              startsAt: at ? new Date(at).getTime() : 0,
            }))
              .then(({ reservation }) => {
                // 다음 예매에서 다시 적지 않도록 연락처를 남겨 둡니다
                if (saved) saveSession({ ...saved, phone })
                /*
                  입금 화면에 **방금 잡은 자리**를 들고 갑니다. 금액과
                  입금자명이 거기서 갈립니다 — 목으로 떨어지면 남의 금액과
                  남의 이름을 보고 돈을 보내게 됩니다.
                */
                // 무료 공연은 서버가 바로 확정합니다 — 입금 화면 없이 티켓으로
                track('book_done', { showId })
                if (reservation.payState === 'confirmed') goBack(P.ticket(showId))
                else navigate(P.deposit(showId), { replace: true, state: { reservation } })
              })
              .catch((e) => {
                track('book_failed', { showId, code: e instanceof JoinApiError ? e.code : String(e?.name || 'error') })
                setFailed(reserveFailMessage(e))
              })
              .finally(() => setSending(false))
          }}
        >
          {sending ? '예매를 접수하고 있습니다' : free ? '무료로 예매하기' : `${won(total)} · 예매하기`}
        </Button>
      </div>
    </Phone>
  )
}

export default D2Book
