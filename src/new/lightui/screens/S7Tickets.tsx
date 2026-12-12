import { useNavigate, useSearchParams } from 'react-router-dom'
import Phone from '../components/Phone.tsx'
import TabBar from '../components/TabBar.tsx'
import SectionHeader from '../components/SectionHeader.tsx'
import Icon from '../components/Icon.tsx'
import { P } from '../paths.ts'
import { myTickets as t } from '../../mocks/bandyLight.ts'
import { useTicketStates, COPY } from '../pay/ticketState.ts'
import { useMyReservations } from '../tickets/reservations.ts'
import { whenText, isToday } from '../shows/myTickets.ts'
import { usePublicShows } from '../shows/publicShows.ts'
import { useMyCrewShows } from '../shows/crew.ts'
import { isDemoUser } from '../clubs/owner.ts'
import '../shows/crew.css'
import './S7Tickets.css'

type TabKey = 'upcoming' | 'past' | 'cancelled'

/** 목록 한 줄 — 서버에서 온 것과 적어 둔 것이 같은 모양으로 그려집니다 */
interface Row {
  id: string
  tab: string
  /** 포스터. 서버 예매에는 없어서 비어 있을 수 있습니다 */
  thumb?: string
  title: string
  when: string
  what: string
  badge: string
  /** 꼭 봐야 하는 것(마감·입금)만 빨강 — 규칙 7 */
  urgent?: boolean
  /** 공연 당일이면 티켓 대신 공연 정보로 갑니다 */
  today?: boolean
  /**
   * 서버에서 온 예매인가.
   *
   * 「공연 정보 · 셋리스트」 와 당일 화면(P1)은 적어 둔 공연에만 있습니다.
   * 진짜 예매를 거기로 보내면 「공연을 찾지 못했어요」 가 나옵니다 — 길이
   * 끊깁니다. 서버 예매는 티켓 화면으로 보냅니다, 셋리스트가 거기 있습니다.
   */
  fromServer?: boolean
}

/**
 * S7 내 티켓 목록 — Figma 210:2
 *
 * 탭은 교류 탭과 같은 규칙입니다 — 이동이 아니라 같은 화면에서 목록만 바뀌고,
 * 어떤 탭인지는 `?tab=` 에 남아 뒤로가기로 돌아올 수 있습니다.
 */
const S7Tickets = () => {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()

  const asked = params.get('tab') as TabKey | null
  const tab: TabKey = t.tabs.some((x) => x.key === asked) ? (asked as TabKey) : 'upcoming'
  /**
   * 취소한 예매는 「취소 · 환불」 로 옮겨 갑니다 — D3 에서 취소를 누르면서
   * 그렇게 말해 놓고 목록이 그대로면 취소가 안 된 것으로 보입니다.
   */
  const { stateOf } = useTicketStates()
  /**
   * 적어 둔 다섯 장은 **데모 계정의 티켓**입니다. 진짜 카카오로 들어온
   * 사람에게 보여 주면 남의 예매번호와 QR 을 보여 주는 것이고, 공연 당일
   * 입구에서 그 화면을 내밀게 됩니다 (clubs/owner.ts).
   */
  const demo = isDemoUser()
  /**
   * 서버에 남은 내 예매. **이게 참입니다.**
   *
   * 전에는 이 화면이 적어 둔 다섯 장만 들고 있었고 그마저 데모 계정에만
   * 보여 줬습니다. 진짜로 예매한 사람은 빈 목록을 봤습니다 — 예매는 됐는데
   * 「내 티켓」 이 비어 있으면 안 된 것으로 읽습니다.
   *
   * 받아 오는 자리는 `tickets/reservations.ts` 하나입니다. 두 군데서
   * 부르면 같은 걸 두 번 묻고, 둘의 답이 다를 때 어느 쪽을 그릴지
   * 정해진 데가 없습니다. 거기가 못 올린 예매도 같이 들고 있습니다.
   */
  const { items: mine, offline } = useMyReservations()
  /**
   * 내가 서는 공연 — 부원으로 들어온 사람이 자기 공연을 보는 자리.
   *
   * 예매한 공연과 섞지 않습니다. 서는 공연에는 티켓도 예매번호도 없어서
   * 같은 목록에 두면 표를 산 줄 알게 됩니다.
   */
  const { load: crew } = useMyCrewShows()
  const crewShows = crew.state === 'ready' ? crew.shows : []

  /*
    포스터는 예매 문서에 없고 공연 문서에 있습니다.

    그래서 티켓 목록의 포스터 자리가 늘 빈 네모였습니다. 어느 공연인지는
    제목으로만 알 수 있었고, 같은 동아리 공연이 둘이면 그마저 헷갈렸습니다.
    공연 목록을 한 번 받아 공연 id 로 포스터를 찾습니다 — 둘러보기가 이미
    부르는 길이라 새로 물어볼 것이 없습니다.
  */
  const feed = usePublicShows()
  const posterOf = (eventId: string) =>
    feed.shows.find((s) => s.id === eventId)?.poster || undefined

  const real: Row[] = mine.map((r) => ({
    id: r.eventId,
    thumb: posterOf(r.eventId),
    tab:
      r.payState === 'cancelled'
        ? 'cancelled'
        : // 공연이 끝난 뒤 반나절은 아직 「예정」 으로 둡니다 (서버 목록과 같은 기준)
          r.startsAt && r.startsAt < Date.now() - 12 * 60 * 60 * 1000
          ? 'past'
          : 'upcoming',
    title: r.eventTitle || r.clubName || '예매한 공연',
    when: whenText(r.startsAt),
    what: `${r.headcount}매`,
    /**
     * 못 올린 예매에 「입금 전」 을 붙이면 자리가 잡힌 줄로 읽힙니다.
     * 입금 전이면 그걸 먼저 말합니다 — 그냥 오면 안 됩니다.
     */
    badge: r.pending
      ? r.failed
        ? '들어가지 못함'
        : '서버에 올리는 중'
      : isToday(r.startsAt) && r.payState !== 'waiting'
        ? '오늘'
        : COPY[r.payState].pill,
    urgent: r.pending || r.payState === 'waiting' || isToday(r.startsAt),
    today: isToday(r.startsAt),
    fromServer: true,
  }))

  const demoRows: Row[] = (demo ? t.items : []).map((item) =>
    stateOf(item.id) === 'cancelled'
      ? // 취소한 예매에 「오늘」 빨강 배지가 그대로 붙어 있으면 아직 가는 줄 압니다
        { ...item, tab: 'cancelled', badge: '취소함', urgent: false, today: false }
      : item,
  )

  // 같은 공연이 둘에 다 있으면 서버 쪽을 씁니다
  const all: Row[] = [...real, ...demoRows.filter((d) => !real.some((r) => r.id === d.id))]
  const items = all.filter((item) => item.tab === tab)

  /**
   * 날짜별 예매 수는 적어 둔 값이었습니다 — 취소해도 그대로 남습니다.
   * 목록에서 셉니다. 「일반 2매 · 음료 1잔」 에서 매수만 꺼냅니다.
   */
  const counts = all
    .filter((item) => item.tab === 'upcoming')
    .map((item) => ({
      k: item.when.split(' ')[0],
      value: Number(/(\d+)매/.exec(item.what)?.[1] ?? 1),
    }))
  const countMax = Math.max(1, ...counts.map((c) => c.value))

  const goTab = (next: TabKey) => {
    const q = new URLSearchParams(params)
    if (next === 'upcoming') q.delete('tab')
    else q.set('tab', next)
    setParams(q)
  }

  return (
    <Phone>
      <div className="lui-body">
        <div className="s7">
          <div className="s7__gap-14" />
          <div className="s7__head">
            <h1 className="s7__title">내 티켓</h1>
            {/* 「전체 5장」 도 적어 둔 값이었습니다 — 셉니다.
                한 장도 없으면 아예 뺍니다. 빈 자리에 「없음」 만 떠 있으면
                그게 무엇의 없음인지 알 수 없고, 아래 본문이 이미
                「예정된 공연이 없어요」 라고 말하고 있습니다. */}
            {all.length > 0 && (
              <span className="lui-pill lui-pill--lg lui-pill--outline">
                전체 {all.length}장
              </span>
            )}
          </div>

          <div className="s7__gap-14" />
          <div className="lui-utabs lui-utabs--accent" role="tablist">
            {t.tabs.map((x) => (
              <button
                key={x.key}
                type="button"
                role="tab"
                aria-selected={x.key === tab}
                className={`lui-utab${x.key === tab ? ' lui-utab--on' : ''}`}
                onClick={() => goTab(x.key as TabKey)}
              >
                {x.label}
              </button>
            ))}
          </div>

          {/* 서버에 못 물어봤으면 그렇다고 적습니다 — 이 기기에 남은 사본만
              보여 주면서 전부라고 하면, 없는 티켓을 없다고 믿게 됩니다 */}
          {offline && (
            <>
              <div className="s7__gap-14" />
              <p className="s7__offline">
                서버에 연결하지 못해 이 기기에 남은 예매만 보여 주고 있어요. 다른 기기에서 한
                예매는 연결되면 함께 보입니다.
              </p>
            </>
          )}

          <div className="s7__gap-14" />
          <div className="s7__list">
            {items.length === 0 && <p className="s7__empty">{t.empty[tab]}</p>}
            {items.map((item) => (
              <div key={item.id} className="lui-card s7-item">
                {/* 줄 전체가 눌립니다. 전에는 제목 쪽만 눌려서, 오른쪽의 상태 배지와
                    화살표를 누르면 아무 일도 없었습니다 */}
                <div
                  className="s7-item__row s7-item__row--tap"
                  onClick={() =>
                    /* 공연 당일에는 티켓보다 「오늘 뭘 할 수 있는지」 가 먼저입니다.
                       당일 화면은 적어 둔 공연에만 있어서, 서버 예매는 티켓으로 */
                    navigate(item.today && !item.fromServer ? P.live(item.id) : P.ticket(item.id))
                  }
                >
                  {/* 포스터가 없는 예매도 있습니다 — 빈 네모라도 자리는 같게 둡니다 */}
                  {item.thumb ? (
                    <img className="s7-item__thumb" src={item.thumb} alt="" />
                  ) : (
                    <span className="s7-item__thumb s7-item__thumb--none" aria-hidden />
                  )}
                  {/* 누르는 일은 바깥 줄이 받습니다 — 키보드로는 이 버튼이 받습니다 */}
                  <button type="button" className="s7-item__main">
                    <span className="s7-item__title">{item.title}</span>
                    <span className="s7-item__sub">{item.when}</span>
                    <span className="s7-item__sub">{item.what}</span>
                  </button>
                  <span className="s7-item__side">
                    {/* 규칙 7 — 마감·입금처럼 꼭 봐야 하는 것만 빨강 */}
                    <span className={`lui-pill lui-pill--lg${item.urgent ? '' : ' lui-pill--outline'}`}>
                      {item.badge}
                    </span>
                    <Icon name="chevron-right" size={18} className="s7-item__chev" />
                  </span>
                </div>

                {/* 다가오는 공연에만 — 끝난 공연과 취소된 건에는 볼 순서가 없습니다.
                    서버 예매는 티켓 화면으로 — 셋리스트가 거기 있습니다 */}
                {tab === 'upcoming' && (
                  <button
                    type="button"
                    className="s7-item__more"
                    onClick={() =>
                      navigate(item.fromServer ? P.ticket(item.id) : P.live(item.id))
                    }
                  >
                    공연 정보 · 셋리스트
                    <Icon name="chevron-right" size={14} />
                  </button>
                )}
              </div>
            ))}
          </div>

          {/* 부원으로 들어온 사람에게만 보입니다 — 서는 공연이 없으면 자리도 없습니다 */}
          {crewShows.length > 0 && (
            <>
              <div className="s7__gap-26" />
              <SectionHeader title="내가 출연하는 공연" aside={`${crewShows.length}개`} />
              <div className="s7__list">
                {crewShows.map((show) => (
                  <div key={show.id} className="lui-card s7-item">
                    <div className="s7-item__row">
                      <span className="s7-item__thumb s7-item__thumb--none" aria-hidden />
                      <button
                        type="button"
                        className="s7-item__main"
                        onClick={() => navigate(P.crewShow(show.id))}
                      >
                        <span className="s7-item__title">{show.title || '우리 공연'}</span>
                        <span className="s7-item__sub">
                          {whenText(show.startsAt, show.venueName)}
                        </span>
                        <span className="s7-item__sub">{show.part || '파트 미정'}</span>
                      </button>
                      <span className="s7-item__side">
                        <span className="lui-pill lui-pill--lg lui-pill--outline">공연진</span>
                        <Icon name="chevron-right" size={18} className="s7-item__chev" />
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}

          {crew.state === 'error' && (
            <>
              <div className="s7__gap-14" />
              {/* 서는 공연이 있는데 못 불러온 것과 없는 것은 다릅니다 */}
              <p className="s7__offline">{crew.message}</p>
            </>
          )}

          {/* 셀 것이 없으면 제목만 남습니다 */}
          {counts.length > 0 && (
            <>
          <div className="s7__gap-26" />
          <SectionHeader title="다가오는 공연 예매 수" />
          <div className="lui-meters">
            {counts.map((row, i) => (
              <div key={row.k} className="lui-meter">
                <span className="lui-meter__k">{row.k}</span>
                <span className="lui-meter__track">
                  <span
                    /* 규칙 7 — 제일 가까운 공연 하나만 빨강 */
                    className={`lui-meter__fill lui-meter__fill--${i === 0 ? 'accent' : 'soft'}`}
                    style={{ width: `${(row.value / countMax) * 100}%` }}
                  />
                </span>
                <span className="lui-meter__v">{row.value}매</span>
              </div>
            ))}
          </div>
            </>
          )}
        </div>
      </div>
      <TabBar active="ticket" />
    </Phone>
  )
}

export default S7Tickets
