import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import Phone from '../components/Phone.tsx'
import TopBar from '../components/TopBar.tsx'
import TabBar from '../components/TabBar.tsx'
import SectionHeader from '../components/SectionHeader.tsx'
import ListRow from '../components/ListRow.tsx'
import Button from '../components/Button.tsx'
import Icon from '../components/Icon.tsx'
import DirectionsSheet from '../components/DirectionsSheet.tsx'
import VenueMap from '../components/VenueMap.tsx'
import { P } from '../paths.ts'
import { useLikes } from '../likes.ts'
import { useMembership } from '../auth/membership.ts'
import { getSession } from '../auth/kakao.ts'
import { useGoBack } from '../useGoBack.ts'
import { useDismiss } from '../components/useDismiss.ts'
import { showDetailFor, showMissing, mapShows } from '../../mocks/bandyLight.ts'
import { useStage } from '../shows/stage.ts'
import { getMyShow } from '../shows/myShows.ts'
import { usePublicShow } from '../shows/publicShow.ts'
import ShopList from '../shows/ShopList.tsx'
import { DEMO } from '../demo.ts'
import { showWhen } from '../calendar.ts'
import ShareShowSheet from '../share/ShareShowSheet.tsx'
import Setlist from '../shows/Setlist.tsx'
import { setlistRows, songCount } from '../shows/setlistRows.ts'
import mapVenue from '../assets/map-venue.svg'
import { hostLine } from '../shows/hostLine.ts'
import Face from '../components/Face.tsx'
import { useClubLogos } from '../clubs/logos.ts'
import { useReservation } from '../tickets/reservations.ts'
import './D1Show.css'
import BookerBar from '../tickets/BookerBar.tsx'
import { useClubReservations } from '../tickets/clubReservations.ts'

/**
 * D1 공연 상세 — Figma 183:2
 *
 * 어느 공연을 눌러도 「멜로딕 단독 공연」 이 나왔습니다. 부산 공연을 눌러도
 * 라디오가가가 뜨고 가격도 잔여석도 멜로딕 것이었습니다 — 주소의 id 로
 * 찾습니다.
 *
 * 아래 버튼은 **공연 단계**를 따릅니다. 아직 열지 않은 공연에 「예매하기」 가
 * 있으면 눌러서 입금 안내까지 가 버립니다.
 */
const D1Show = () => {
  const navigate = useNavigate()
  const goBack = useGoBack()
  /*
    주소에 공연이 없을 때 데모 공연으로 떨어지고 있었습니다. 길이
    바뀌거나 주소가 모자라면 조용히 남의(적어 둔) 공연이 열립니다.
    없으면 없다고 해야 합니다.
  */
  const { showId = '' } = useParams()
  const { isLiked, toggleLike } = useLikes()
  /*
    이미 예매한 공연인가.

    예매한 공연을 다시 열어도 「예매하기」 만 있어서, 예매가 됐는지 몰라 한 번 더
    하는 사람이 있었습니다. 막지는 않습니다 — 친구 표를 나중에 더 사는 것은 보통
    있는 일이고, 큰 예매처도 한 사람이 살 수 있는 매수까지는 여러 번 받습니다.
    대신 예매한 사실을 먼저 보여 주고, 큰 버튼은 내 티켓으로 보냅니다.
  */
  const { reservation: mineBooked } = useReservation(showId)
  const booked =
    mineBooked &&
    !mineBooked.pending &&
    mineBooked.payState !== 'cancelled' &&
    mineBooked.payState !== 'refunded'
      ? mineBooked
      : null
  /**
   * 「내가 운영진인가」 가 아니라 「이 공연을 올린 동아리의 운영진인가」
   * 입니다. 앞의 것만 보면 어느 동아리 운영진에게나 남의 공연에 수정
   * 길이 뜨고, 눌러도 서버가 거절합니다.
   */
  const { memberships, switchMembership } = useMembership()
  const [dirs, setDirs] = useState(false)
  const [share, setShare] = useState(false)
  // 포스터를 크게 보기 — 공연 정보가 포스터에만 적혀 있는 경우가 많습니다
  const [zoom, setZoom] = useState(false)
  useDismiss(zoom, () => setZoom(false))
  // 셋리스트가 길면 앞의 몇 곡만 보여 주고 펼치게 합니다
  const [allSongs, setAllSongs] = useState(false)
  /**
   * 우리가 만든 공연도 상세가 있어야 합니다. 예매를 열어 놓고 관객이
   * 눌렀더니 「그 공연을 찾을 수 없어요」 면 연 적이 없는 것과 같습니다.
   * 아직 적은 것이 제목·일시·공연장뿐이라 그만큼만 그립니다.
   */
  /**
   * 내 기기에 베껴 둔 것 먼저, 없으면 서버에 물어봅니다.
   *
   * 베껴 둔 것만 보고 있었습니다. 그러니 예매 링크를 받은 관객에게는
   * 늘 「찾을 수 없어요」 였습니다.
   */
  /*
    서버에 있는 것이 먼저입니다.

    기기에 베껴 둔 것이 이기고 있었습니다. 그 사본은 공연을 만들 때 적은
    제목·일시·공연장뿐이라, 뒤에 포스터를 올리고 공연장 주소를 적어도
    만든 사람 화면에는 영영 안 보였습니다 — 포스터 자리가 비고 가격은
    「가격 미정」 이었습니다. 베껴 둔 것은 서버가 답하기 전까지만 씁니다.
  */
  const logoOf = useClubLogos()
  const cached = getMyShow(showId)
  const remote = usePublicShow(showId)
  const fresh = remote.state === 'found' ? remote.show : null
  const sale = remote.state === 'found' ? remote.sale : null
  const mine = fresh ?? cached
  // 서버가 값을 줬으면 더는 얇은 상세가 아닙니다 — 가격도 좌석도 압니다
  const thin = !sale
  const s = mine
    ? {
        id: mine.id,
        hero: mine.poster ?? '',
        /*
          「우리 공연」 은 그 동아리에 든 사람에게만 답니다. 서버가 찾은 공연이면
          누구에게나 달고 있어서, 예매 링크로 들어온 관객과 다른 동아리 사람도
          「우리 공연」 을 봤습니다.
        */
        badges: memberships.some((m) => m.clubId === mine.clubId) ? ['우리 공연'] : [],
        titleLines: [mine.title, ''] as [string, string],
        // 연합 공연이면 함께 여는 동아리까지 한 줄로
        host: hostLine(mine.clubName, sale?.coHosts),
        info: [
          { k: '일시', v: showWhen(mine.at) },
          { k: '장소', v: mine.venue },
        ],
        lineup: [],
        about: sale?.description ? sale.description.split('\n') : [],
        // 좌표를 모르면 0 입니다. 서울시청을 넣어 두면 길찾기가 시청으로 갑니다
        venue: {
          name: mine.venue,
          address: sale?.venueAddress ?? '',
          lat: sale?.venueLat ?? 0,
          lng: sale?.venueLng ?? 0,
          placeId: sale?.venuePlaceId ?? '',
          placeName: sale?.venuePlaceName ?? '',
        },
        // 소개는 없어도 셋리스트를 적어 둔 공연이면 올린 것이 있는 것입니다
        notice: sale?.description || sale?.setlist ? '' : '아직 자세한 내용을 올리지 않았습니다.',
        price: !sale ? '가격 미정' : sale.price > 0 ? `${sale.price.toLocaleString()}원` : '무료',
        priceValue: sale?.price ?? 0,
        remain: sale?.seatsLeft == null ? '' : `${sale.seatsLeft}석 남음`,
        thin,
      }
    : DEMO
      ? showDetailFor(showId)
      : null
  /*
    셋리스트는 티켓에만 나오고 있었습니다. 예매하기 전에 무슨 곡을 하는지
    보고 싶은 사람이 볼 길이 없었습니다.

    따로 적은 셋리스트가 없는 옛 공연은 서버가 소개 글을 셋리스트 칸에도
    돌려줍니다. 그대로 그리면 소개 글이 「1번 곡」 으로 한 번 더 나옵니다.
  */
  const setlist =
    sale && sale.setlist && sale.setlist !== sale.description ? setlistRows(sale.setlist) : []
  const SONGS_SHOWN = 6
  const longSetlist = setlist.length > SONGS_SHOWN + 2
  // 여는 동아리들 — 프로필 원과 이름을 누르면 그 동아리 페이지로 갑니다
  const hosts = mine
    ? [{ clubId: mine.clubId ?? '', clubName: mine.clubName }, ...(sale?.coHosts ?? [])].filter((h) => h.clubName)
    : s?.host
      ? [{ clubId: '', clubName: s.host }]
      : []
  const canEdit = !!mine?.clubId && memberships.some(
    (m) => m.clubId === mine.clubId && m.role === 'manager',
  )
  /*
    운영진에게만 — 이 공연을 몇 명이 예매했는지와 명단으로 가는 길.
    관객에게는 안 보입니다(서버도 운영진이 아니면 명단을 주지 않습니다).
  */
  const { load: bookers } = useClubReservations(canEdit && mine?.clubId ? mine.clubId : '', showId)
  const at = mine?.at ?? mapShows.find((show) => show.id === showId)?.at
  const { stage, open } = useStage(showId, at)

  // 아직 물어보는 중입니다. 여기서 「없어요」 라고 하면 있는 공연도 한 번은
  // 없다고 했다가 뒤늦게 바뀝니다. 관객은 그 사이에 닫습니다.
  if (!s && remote.state === 'loading') {
    return (
      <Phone>
        <div className="lui-body">
          <div className="d1-missing">
            <p className="d1-missing__body">불러오는 중…</p>
          </div>
        </div>
      </Phone>
    )
  }

  // 모르는 공연이면 없다고 말합니다 — 남의 공연을 보여 주지 않습니다
  if (!s) {
    return (
      <Phone>
        <TopBar title="공연" />
        <div className="lui-body">
          <div className="d1__body">
            <div className="d1__gap-26" />
            <div className="lui-card d1-missing">
              <p className="d1-missing__title">{showMissing.title}</p>
              <p className="d1-missing__body">{showMissing.body}</p>
              <Button variant="ghost" onClick={() => navigate(P.home)}>
                {showMissing.cta}
              </Button>
            </div>
          </div>
        </div>
        <TabBar active="home" />
      </Phone>
    )
  }

  /**
   * 단계마다 아래 버튼이 할 수 있는 일이 다릅니다.
   * 얇은 상세(지도에만 있는 공연)는 가격도 좌석도 모르니 팔 수 없습니다 —
   * 「예매하기」 를 두면 가격 미정인 채로 입금 안내까지 가 버립니다.
   */
  const BOTTOM = s.thin
    ? // 지난 공연에 「아직」 이라고 하면 곧 열릴 것처럼 들립니다. 이미
      // 끝난 날짜를 보고 온 사람에게는 그게 틀린 말입니다.
      stage === 'settling'
      ? { label: '공연이 종료되었습니다', on: false }
      : { label: '아직 예매를 받지 않습니다', on: false }
    : {
    draft: { label: '예매 준비 중입니다', on: false },
    gathering: { label: '함께 공연할 팀을 모으는 중', on: false },
    // 로그인 없이 보고 있으면 누르는 순간 로그인으로 간다는 것을 미리 적습니다
    selling: { label: getSession() ? '예매하기' : '로그인하고 예매하기', on: true },
    closed: { label: '예매가 마감됐습니다', on: false },
    // 당일에도 마감 전이면 예매를 받습니다
    today: open
      ? { label: getSession() ? '예매하기' : '로그인하고 예매하기', on: true }
      : { label: '오늘 공연입니다', on: true },
    settling: { label: '끝난 공연입니다', on: false },
      }[stage]

  // 끝난 공연에 「가격 미정」 은 아직 정하는 중으로 읽혀서, 끝났으면 값을 말하지 않습니다
  const priceRows = stage === 'settling' ? [] : [
    { k: '가격', v: s.price },
    ...(s.remain ? [{ k: '좌석', v: s.remain }] : []),
  ]

  return (
    <Phone>
      {/* 포스터를 흐리게 해서 화면 뒤에 깝니다 — 공연마다 배경이 달라집니다 */}
      {s.hero && (
        <div className="d1__backdrop" aria-hidden>
          <img src={s.hero} alt="" onLoad={(e) => e.currentTarget.parentElement?.classList.add('d1__backdrop--on')} />
        </div>
      )}
      <div className="lui-body">
        <div className={`d1__hero${s.hero ? '' : ' d1__hero--none'}`}>
          {s.hero ? (
            /*
              포스터에만 적힌 것이 많습니다 — 셋리스트, 입장료, 오시는 길.
              윗부분만 잘려 보이면 읽을 수가 없어서 눌러 크게 봅니다.
            */
            <button
              type="button"
              className="d1__hero-open"
              onClick={() => setZoom(true)}
              aria-label="포스터 크게 보기"
            >
              <img src={s.hero} alt="" />
            </button>
          ) : (
            <span className="d1__hero-blank">포스터 없음</span>
          )}
          <button type="button" className="d1__round" onClick={() => goBack()} aria-label="뒤로">
            <Icon name="chevron-left" size={20} />
          </button>
          <div className="d1__hero-right">
            <button
              type="button"
              className={`d1__round${isLiked(showId) ? ' d1__round--on' : ''}`}
              aria-label="찜하기"
              aria-pressed={isLiked(showId)}
              onClick={() => toggleLike(showId)}
            >
              <Icon name="heart" size={18} />
            </button>
            <button
              type="button"
              className="d1__round"
              /* 초대하기(내 표에 친구 부르기)가 아니라 이 공연 공유하기입니다 */
              onClick={() => setShare(true)}
              aria-label="이 공연 공유하기"
            >
              <Icon name="share" size={18} />
            </button>
          </div>
        </div>

        <div className="d1__body">
          <div className="d1__gap-20" />

          <div className="d1__badges">
            {s.badges.map((b, i) => (
              <span key={b} className={`d1-badge${i === 0 ? ' d1-badge--accent' : ''}`}>
                {b}
              </span>
            ))}
          </div>

          <div className="d1__gap-14" />
          <h1 className="d1__title">
            {s.titleLines[0]}
            {s.titleLines[1] && (
              <>
                <br />
                {s.titleLines[1]}
              </>
            )}
          </h1>

          <div className="d1__gap-14" />
          {/*
            동아리 이름이 회색 글자 한 줄이라 누를 수 없었습니다. 공연을 보고 그 동아리가
            궁금해져도 갈 길이 「출연 팀」 까지 내려가야 나왔습니다.
          */}
          <div className="d1__host">
            {hosts.map((h) => {
              const inner = (
                <>
                  <span className="d1__host-face">
                    <Face initial={h.clubName.slice(0, 1)} src={logoOf(h.clubId)} />
                  </span>
                  {h.clubName}
                </>
              )
              // 밴디에 등록되지 않은 동아리는 갈 페이지가 없습니다 — 누르는 모양을 하지 않습니다
              return h.clubId ? (
                <button key={h.clubName} type="button" className="d1__host-chip" onClick={() => navigate(P.club(h.clubId))}>
                  {inner}
                  <Icon name="chevron-right" size={14} />
                </button>
              ) : (
                <span key={h.clubName} className="d1__host-chip d1__host-chip--flat">
                  {inner}
                </span>
              )
            })}
          </div>

          <div className="d1__gap-26" />
          <div className="d1__info">
            {[...s.info, ...priceRows].map((row) => (
              <div key={row.k} className="d1__info-row">
                <span className="d1__info-k">{row.k}</span>
                <span className="d1__info-v">{row.v}</span>
              </div>
            ))}
          </div>

          {/*
            우리 공연이면 여기서 고칠 수 있어야 합니다. 상세는 운영진이
            「올린 게 어떻게 보이나」 를 확인하러 들어오는 자리인데, 틀린
            것을 보고도 고칠 데가 없었습니다.

            포스터를 올릴 동아리가 보고 있는 쪽과 어긋나면 포스터가 남의
            칸으로 올라갑니다 — 들어가기 전에 이 동아리로 맞춰 둡니다.
          */}
          {canEdit && (
            <>
              <div className="d1__gap-26" />
              {/* 운영진이 이 화면에서 제일 먼저 궁금한 것은 예매자 수입니다 — 수정 버튼보다 위에 */}
              <BookerBar
                count={bookers.state === 'ready' ? bookers.summary : null}
                failed={bookers.state === 'error'}
                onOpen={() => navigate(P.showGuests(showId))}
              />
              <div className="d1__gap-10" />
              <button
                type="button"
                className="lui-card d1-edit"
                onClick={() => {
                  if (mine?.clubId) switchMembership(mine.clubId)
                  // 저장하고 나면 이 화면으로 돌아옵니다 (수정 화면이 기록에 남지 않게)
                  navigate(P.showEdit(showId), { state: { from: 'show' } })
                }}
              >
                <span className="d1-edit__main">
                  <span className="d1-edit__title">공연 정보 수정</span>
                  <span className="d1-edit__sub">포스터 · 공연장 · 가격 · 셋리스트</span>
                </span>
                <Icon name="chevron-right" size={16} className="d1-edit__chev" />
              </button>
            </>
          )}

          {/* 지도에서 만든 얇은 상세에는 출연 팀도 소개도 없습니다.
              빈 제목만 두면 아직 안 불러온 것처럼 보입니다 */}
          {s.lineup.length > 0 && (
            <>
              <div className="d1__gap-26" />
              <SectionHeader title="출연 팀" aside={`${s.lineup.length}팀`} />
              <div className="lui-card d1__lineup">
                {/* 이름을 동아리 id 로 쓰고 있었습니다 — `/ui/club/멜로딕` 은
                    늘 「등록 전 동아리」 입니다. id 를 아는 팀만 누릅니다 */}
                {s.lineup.map((team) => (
                  <ListRow
                    key={team.name}
                    avatar={team.initial}
                    title={team.name}
                    sub={team.sub}
                    chevron={Boolean(team.id)}
                    onClick={team.id ? () => navigate(P.club(team.id as string)) : undefined}
                  />
                ))}
              </div>
            </>
          )}

          {s.about.length > 0 && (
            <>
              <div className="d1__gap-26" />
              <SectionHeader title="공연 소개" />
              <p className="d1__about">{s.about.join('\n')}</p>
            </>
          )}

          {setlist.length > 0 && (
            <>
              <div className="d1__gap-26" />
              <SectionHeader
                title="셋리스트"
                aside={`${songCount(setlist)}곡`}
              />
              <Setlist rows={longSetlist && !allSongs ? setlist.slice(0, SONGS_SHOWN) : setlist} card />
              {longSetlist && (
                <Button block size="sm" variant="ghost" className="d1__more" onClick={() => setAllSongs((v) => !v)}>
                  {allSongs ? '접기' : '셋리스트 전체 보기'}
                </Button>
              )}
            </>
          )}

          {sale && sale.shop.length > 0 && (
            <>
              <div className="d1__gap-26" />
              <SectionHeader title="굿즈 · 음료" />
              <ShopList
                items={sale.shop}
                limit={4}
                onBuy={booked && open ? () => navigate(P.liveStore(s.id)) : undefined}
              />
            </>
          )}

          <div className="d1__gap-26" />
          <SectionHeader title="공연장" aside="길찾기" onAside={() => setDirs(true)} />
          <div className="lui-card d1__venue">
            {s.venue.lat !== 0 && s.venue.lng !== 0 ? (
              <VenueMap
                lat={s.venue.lat}
                lng={s.venue.lng}
                label={s.venue.name}
                onOpen={() => setDirs(true)}
              />
            ) : (
              // 그린 지도는 데모에서만. 실제 공연에 깔면 아무 데도 안
              // 가리키는 지도가 됩니다
              DEMO && !mine && (
                <div className="d1__venue-map">
                  <img src={mapVenue} alt="" />
                </div>
              )
            )}
            <ListRow
              title={s.venue.name}
              sub={s.venue.address}
              chevron
              onClick={() => setDirs(true)}
            />
          </div>

          <div className="d1__gap-26" />
          {s.notice && <p className="d1__notice">{s.notice}</p>}
        </div>
      </div>

      {zoom && s.hero && (
        // 아무 데나 눌러도 닫힙니다 — 크게 본 뒤 돌아갈 길이 하나뿐이면
        // 뒤로가기로 공연을 통째로 나가게 됩니다
        <div
          className="d1-zoom"
          role="dialog"
          aria-modal="true"
          aria-label="포스터"
          onClick={() => setZoom(false)}
        >
          <img className="d1-zoom__img" src={s.hero} alt={`${s.titleLines[0]} 포스터`} />
          <button type="button" className="d1-zoom__close" aria-label="닫기">
            닫기
          </button>
        </div>
      )}

      <DirectionsSheet venue={s.venue} open={dirs} onClose={() => setDirs(false)} />
      <ShareShowSheet showId={showId} show={mine} open={share} onClose={() => setShare(false)} />

      {booked && open && (
        <p className="d1__booked">
          이미 {booked.headcount}매 예매하신 공연입니다.
          <button type="button" className="d1__booked-more" onClick={() => navigate(P.book(s.id))}>
            추가로 예매하기
          </button>
        </p>
      )}
      <div className="lui-bottombar">
        {booked && open ? (
          <Button onClick={() => navigate(P.ticket(s.id))}>내 티켓 보기</Button>
        ) : canEdit && stage === 'settling' ? (
          /* 끝난 공연에서 운영진이 할 일은 정산입니다 — 눌리지 않는 「끝난 공연입니다」 대신 */
          <Button
            onClick={() => {
              if (mine?.clubId) switchMembership(mine.clubId)
              navigate(`${P.settlement}?show=${encodeURIComponent(s.id)}`)
            }}
          >
            정산 보기
          </Button>
        ) : (
          <Button
            disabled={!BOTTOM.on}
            onClick={() => navigate(stage === 'today' && !open ? P.live(s.id) : P.book(s.id))}
          >
            {BOTTOM.label}
          </Button>
        )}
      </div>
    </Phone>
  )
}

export default D1Show
