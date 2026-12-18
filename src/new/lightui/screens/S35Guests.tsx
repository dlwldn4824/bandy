import { useNavigate, useParams } from 'react-router-dom'
import Phone from '../components/Phone.tsx'
import TopBar from '../components/TopBar.tsx'
import TabBar from '../components/TabBar.tsx'
import SectionHeader from '../components/SectionHeader.tsx'
import Button from '../components/Button.tsx'
import Icon from '../components/Icon.tsx'
import { P } from '../paths.ts'
import { getMyShow } from '../shows/myShows.ts'
import { getMembership } from '../auth/membership.ts'
import { showWhen } from '../calendar.ts'
import { useClubReservations } from '../tickets/clubReservations.ts'
import { COPY } from '../pay/ticketState.ts'
import '../tickets/tickets.css'

/**
 * S35 예매자 — 운영진이 **누가 몇 장 예매했는지** 보는 자리.
 *
 * 예매는 서버에 남는데 그걸 읽는 화면이 없었습니다. 그래서 공연 날까지
 * 운영진은 몇 명이 오는지 몰랐고, 입구에서 이름을 받아 적었습니다.
 *
 * 기기에 베껴 두지 않습니다 — 남의 이름과 연락처입니다.
 */

/** 01012345678 → 010-1234-5678. 모양이 다르면 그대로 보여 줍니다 */
const phoneText = (phone: string) => {
  const d = String(phone ?? '').replace(/\D/g, '')
  if (d.length === 11) return `${d.slice(0, 3)}-${d.slice(3, 7)}-${d.slice(7)}`
  if (d.length === 10) return `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}`
  return phone
}

const bookedAt = (ms: number) => {
  if (!ms) return ''
  const d = new Date(ms)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${p(d.getMonth() + 1)}.${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())} 예매`
}

/** 운영진이 통장을 보고 확인해야 하는 예매인가 */
const needsPay = (state: string) => state === 'waiting' || state === 'reported'

const S35Guests = () => {
  const navigate = useNavigate()
  const { showId = '' } = useParams()
  const mine = getMyShow(showId)
  /**
   * 어느 동아리 공연인지. 공연에 적힌 주인을 먼저 봅니다 — 보는 사람의
   * 소속으로 물으면 남의 공연 예매자를 달라고 하게 됩니다(서버가 403 으로
   * 막지만, 막힌 까닭이 화면에서는 「운영진이 아니다」 로 보입니다).
   */
  const clubId = mine?.clubId || getMembership()?.clubId || ''
  const { load, reload } = useClubReservations(clubId, showId)
  const needPay = load.state === 'ready' ? load.rows.filter((r) => needsPay(r.payState)).length : 0
  /** 다른 동아리에서 온 관객 — 동아리별 사람 수. 취소한 예매는 세지 않습니다 */
  const fromClubs = (() => {
    if (load.state !== 'ready') return []
    const by = new Map<string, { people: number; who: string[] }>()
    for (const r of load.rows) {
      if (!r.sourceClubName || r.payState === 'cancelled') continue
      const c = by.get(r.sourceClubName) ?? { people: 0, who: [] }
      c.people += r.headcount || 1
      c.who.push(`${r.name} · ${r.headcount || 1}매`)
      by.set(r.sourceClubName, c)
    }
    return [...by.entries()].map(([name, c]) => ({ name, ...c })).sort((a, b) => b.people - a.people)
  })()
  /** 예매하면서 산 굿즈 · 음료 — 품목별 개수와 산 사람. 취소한 예매는 세지 않습니다 */
  const goods = (() => {
    if (load.state !== 'ready') return []
    const by = new Map<string, { name: string; qty: number; won: number; who: string[] }>()
    for (const r of load.rows) {
      if (r.payState === 'cancelled') continue
      for (const a of r.addons ?? []) {
        const g = by.get(a.id) ?? { name: a.name, qty: 0, won: 0, who: [] }
        g.qty += a.qty
        g.won += a.price * a.qty
        const dueQty = r.dueAddons?.find((d) => d.id === a.id)?.qty ?? 0
        g.who.push(
          `${r.name} · ${a.qty}개${needsPay(r.payState) ? ' · 입금 확인 전' : dueQty > 0 ? ` · ${dueQty}개 입금 확인 전` : ''}`,
        )
        by.set(a.id, g)
      }
    }
    return [...by.values()].sort((a, b) => b.qty - a.qty)
  })()
  const goodsWon = goods.reduce((sum, g) => sum + g.won, 0)

  return (
    <Phone>
      <TopBar fallback={P.showStage(showId)} title="예매자" />
      <div className="lui-body">
        <div className="s35">
          <div className="s35__gap-14" />
          <p className="s35__title">{mine?.title || '이 공연'}</p>
          {mine?.at && <p className="s35__when">{`${showWhen(mine.at)} · ${mine.venue}`}</p>}

          {load.state === 'loading' && (
            <>
              <div className="s35__gap-26" />
              <p className="s35__empty">예매자를 불러오고 있습니다.</p>
            </>
          )}

          {load.state === 'error' && (
            <>
              <div className="s35__gap-26" />
              {/* 왜 안 되는지와 무엇을 하면 되는지를 그 자리에서 */}
              <p className="s35__bad" role="alert">
                {load.message}
              </p>
              <div className="s35__gap-14" />
              <Button variant="ghost" block onClick={reload}>
                다시 불러오기
              </Button>
            </>
          )}

          {load.state === 'ready' && (
            <>
              <div className="s35__gap-22" />
              <div className="lui-card s35__sum">
                <span className="s35__sum-cell">
                  <span className="s35__sum-k">예매</span>
                  <span className="s35__sum-v">{load.summary.total}건</span>
                </span>
                <span className="s35__sum-cell">
                  <span className="s35__sum-k">관객</span>
                  <span className="s35__sum-v">{load.summary.headcount}명</span>
                </span>
                <span className="s35__sum-cell">
                  <span className="s35__sum-k">취소</span>
                  <span className="s35__sum-v">{load.summary.cancelled}건</span>
                </span>
              </div>

              {/*
                입금 관리로 가는 길이 화면 맨 아래 회색 글자 한 줄이었습니다.
                누를 수 있는 줄로 안 보였고, 예매자가 많으면 끝까지 내려야
                나왔습니다. 확인할 입금이 있으면 몇 건인지와 함께 위에 둡니다.
              */}
              <div className="s35__gap-14" />
              <Button
                variant={needPay > 0 ? 'primary' : 'ghost'}
                block
                onClick={() => navigate(P.deposits)}
              >
                {needPay > 0 ? `입금 확인하러 가기 · ${needPay}건` : '입금 관리'}
              </Button>

              {/*
                어느 동아리에서 왔는지. 예매할 때 그 사람이 든 동아리를 적어
                두는데 어느 화면에도 안 나왔습니다.
              */}
              <div className="s35__gap-26" />
              <SectionHeader
                title="다른 동아리에서 온 관객"
                aside={fromClubs.length > 0 ? `${fromClubs.length}곳` : undefined}
              />
              <div className="lui-card" style={{ padding: 16 }}>
                {fromClubs.length === 0 ? (
                  <p className="s35__from-none">
                    아직 없습니다. 다른 동아리 부원이 로그인한 상태로 예매하면 어느 동아리에서
                    왔는지 표시됩니다.
                  </p>
                ) : (
                  <ul className="s35__from">
                    {fromClubs.map((c) => (
                      <li key={c.name}>
                        {/* 누가 왔는지 눌러서 펼칩니다 */}
                        <details>
                          <summary>
                            <span>{c.name}</span>
                            <span className="s35__from-n">{c.people}명 ›</span>
                          </summary>
                          <ul className="s35__from-who">
                            {c.who.map((w, i) => <li key={i}>{w}</li>)}
                          </ul>
                        </details>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="s35__gap-26" />
              <SectionHeader
                title="굿즈 · 음료"
                aside={goods.length > 0 ? `${goodsWon.toLocaleString('ko-KR')}원` : undefined}
              />
              <div className="lui-card" style={{ padding: 16 }}>
                {goods.length === 0 ? (
                  <p className="s35__from-none">
                    아직 구매한 사람이 없습니다. 예매할 때 함께 구매하면 품목별 개수와 구매한 사람이
                    표시됩니다.
                  </p>
                ) : (
                  <ul className="s35__from">
                    {goods.map((g) => (
                      <li key={g.name}>
                        <details>
                          <summary>
                            <span>{g.name}</span>
                            <span className="s35__from-n">{g.qty}개 ›</span>
                          </summary>
                          <ul className="s35__from-who">
                            {g.who.map((w, i) => <li key={i}>{w}</li>)}
                          </ul>
                        </details>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="s35__gap-26" />
              <SectionHeader
                title="예매자"
                aside={load.rows.length > 0 ? `${load.rows.length}명` : undefined}
              />
              <div className="s35__list">
                {load.rows.length === 0 && (
                  <p className="s35__empty">
                    아직 예매한 사람이 없습니다. 공연 상태에서 「알리기」 로 링크를 보내시면
                    예매가 들어오는 대로 표시됩니다.
                  </p>
                )}
                {load.rows.map((row) => {
                  const body = (
                    <>
                      <span className="s35-row__main">
                        <span className="s35-row__name">
                          {row.name} · {row.headcount}매
                        </span>
                        <span className="s35-row__sub">
                          {phoneText(row.phone)}
                          {row.createdAt ? ` · ${bookedAt(row.createdAt)}` : ''}
                        </span>
                        {(row.addons ?? []).length > 0 && (
                          <span className="s35-row__sub">
                            {row.addons?.map((a) => `${a.name} ${a.qty}개`).join(', ')}
                          </span>
                        )}
                      </span>
                      <span className="lui-pill lui-pill--outline">{COPY[row.payState].pill}</span>
                    </>
                  )
                  /* 「입금 전」·「입금 확인 중」 인 줄은 눌러서 입금 관리로 갑니다 */
                  return needsPay(row.payState) ? (
                    <button
                      key={row.id}
                      type="button"
                      className="lui-card s35-row s35-row--go"
                      aria-label={`${row.name} 입금 확인하러 가기`}
                      onClick={() => navigate(P.deposits)}
                    >
                      {body}
                      <Icon name="chevron-right" size={16} className="s35-row__chev" />
                    </button>
                  ) : (
                    <div
                      key={row.id}
                      className={`lui-card s35-row${row.payState === 'cancelled' ? ' s35-row--off' : ''}`}
                    >
                      {body}
                    </div>
                  )
                })}
              </div>

              <div className="s35__gap-26" />
              <Button variant="ghost" block onClick={reload}>
                새로 불러오기
              </Button>
            </>
          )}

          <div className="s35__gap-26" />
        </div>
      </div>
      <TabBar active="ops" />
    </Phone>
  )
}

export default S35Guests
