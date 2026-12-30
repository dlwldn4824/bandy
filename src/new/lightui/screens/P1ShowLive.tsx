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
import { P } from '../paths.ts'
import { useGoBack } from '../useGoBack.ts'
import { showLiveFor, showMissing } from '../../mocks/bandyLight.ts'
import { usePublicShow } from '../shows/publicShow.ts'
import ShopList from '../shows/ShopList.tsx'
import { showWhen } from '../calendar.ts'
import ShareShowSheet from '../share/ShareShowSheet.tsx'
import './P1ShowLive.css'
import { PEOPLE_ON, SHAKE_ON } from '../people/enabled.ts'

/**
 * P1 공연 정보 (예매 후) — Figma 293:2
 *
 * 어느 공연을 열어도 멜로딕 11.22 의 순서와 셋리스트가 나왔습니다. 12월
 * 부산 공연에도 「19:00 멜로딕 · 광운대 · 3곡」 에 「지금 무대」 까지
 * 붙어 있었습니다. 남의 순서를 빌려다 놓으면 관객이 그 시각에 맞춰 옵니다.
 *
 * 그 뒤로는 **적어 둔 공연만** 알고 있었습니다. 내 티켓과 티켓 상세가 둘 다
 * 「공연 정보 · 셋리스트」 라고 적힌 길로 여기를 가리키는데, 진짜로 예매한
 * 사람이 그 길을 누르면 「공연을 찾을 수 없어요」 가 떴습니다 — 셋리스트를
 * 보려고 누른 자리에서 공연이 통째로 없다고 한 셈입니다.
 *
 * 서버에서 그 공연을 읽습니다. 셋리스트는 `description` 에 줄바꿈으로
 * 들어 있습니다 — 운영진이 「공연 정보 수정」 에서 적는 그 칸입니다.
 * 곡마다 번호를 매기거나 누가 부르는지를 **지어내지 않습니다.** 적힌
 * 그대로 줄을 지켜 보여 줍니다.
 */
const P1ShowLive = () => {
  const navigate = useNavigate()
  const goBack = useGoBack()
  const [liked, setLiked] = useState(false)
  const [dirs, setDirs] = useState(false)
  const [share, setShare] = useState(false)
  /*
    주소에 공연이 없을 때 데모 공연으로 떨어지고 있었습니다. 길이
    바뀌거나 주소가 모자라면 조용히 남의(적어 둔) 공연이 열립니다.
    없으면 없다고 해야 합니다.
  */
  const { showId = '' } = useParams()
  const mock = showLiveFor(showId)
  const remote = usePublicShow(showId)
  const fresh = remote.state === 'found' ? remote.show : null
  const sale = remote.state === 'found' ? remote.sale : null
  /** 운영진이 적어 둔 공연 소개 · 셋리스트 — 줄을 그대로 지킵니다 */
  const about = sale?.description ?? ''

  /*
    서버에 있는 공연이면 그것이 참입니다. 적어 둔 것은 데모에서만
    남습니다 — 순서(타임라인)와 「할 수 있는 것」 은 아직 서버에 없는
    값이라, 있는 쪽에서만 그립니다.
  */
  const s = fresh
    ? {
        hero: fresh.poster ?? '',
        badges: mock?.badges ?? [],
        titleLines: [fresh.title, ''] as [string, string],
        when: [showWhen(fresh.at), fresh.venue].filter(Boolean).join(' · '),
        entry: mock?.entry ?? { title: '입장 코드 보기', sub: '내 티켓에서 QR 을 엽니다' },
        timeline: mock?.timeline ?? [],
        setlistOwner: mock?.setlistOwner ?? '',
        setlist: mock?.setlist ?? [],
        // 명함 주고받기를 꺼 둔 동안은 「사람」 줄을 빼 둡니다 (people/enabled.ts)
        canDo: (mock?.canDo ?? []).filter((row) => PEOPLE_ON || row.to !== 'people'),
        venue: {
          name: fresh.venue,
          address: sale?.venueAddress ?? '',
          // 모르면 0. 길찾기는 0 이면 주소로 찾습니다
          lat: sale?.venueLat ?? 0,
          lng: sale?.venueLng ?? 0,
        },
        notice: about ? '' : '순서와 셋리스트는 주최 동아리가 등록하면 표시됩니다.',
      }
    : mock

  // 아직 물어보는 중입니다. 여기서 「없어요」 라고 하면 있는 공연도 한 번은
  // 없다고 했다가 뒤늦게 바뀝니다.
  if (!s && remote.state === 'loading') {
    return (
      <Phone>
        <div className="lui-body">
          <div className="p1">
            <div className="p1__gap-26" />
            <p className="p1-missing__body">불러오는 중…</p>
          </div>
        </div>
      </Phone>
    )
  }

  if (!s) {
    return (
      <Phone>
        <TopBar title="공연" />
        <div className="lui-body">
          <div className="p1">
            <div className="p1__gap-26" />
            <div className="lui-card p1-missing">
              <p className="p1-missing__title">{showMissing.title}</p>
              <p className="p1-missing__body">{showMissing.body}</p>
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

  const go = (to: string) => {
    if (to === 'people') navigate(P.livePeople(showId))
    if (to === 'store') navigate(P.liveStore(showId))
    if (to === 'guestbook') navigate(P.liveGuestbook(showId))
  }

  return (
    <Phone>
      <div className="lui-body">
        <div className={`p1__hero${s.hero ? '' : ' p1__hero--none'}`}>
          {s.hero ? <img src={s.hero} alt="" /> : <span className="p1__hero-blank">포스터 없음</span>}
          <button type="button" className="p1__round" onClick={() => goBack()} aria-label="뒤로">
            <Icon name="chevron-left" size={20} />
          </button>
          <div className="p1__hero-right">
            <button
              type="button"
              className={`p1__round${liked ? ' p1__round--on' : ''}`}
              aria-label="찜하기"
              aria-pressed={liked}
              onClick={() => setLiked((v) => !v)}
            >
              <Icon name="heart" size={16} />
            </button>
            <button
              type="button"
              className="p1__round"
              onClick={() => setShare(true)}
              aria-label="이 공연 알리기"
            >
              <Icon name="share" size={18} />
            </button>
          </div>
        </div>

        <div className="p1">
          <div className="p1__gap-14" />
          <div className="p1__badges">
            {s.badges.map((b) => (
              <span key={b.label} className={`lui-pill${b.tone === 'ink' ? ' lui-pill--ink' : ''}`}>
                {b.label}
              </span>
            ))}
          </div>

          <div className="p1__gap-14" />
          <h1 className="p1__title">
            {s.titleLines[0]}
            {s.titleLines[1] && (
              <>
                <br />
                {s.titleLines[1]}
              </>
            )}
          </h1>

          <div className="p1__gap-14" />
          <p className="p1__when">{s.when}</p>

          <div className="p1__gap-26" />
          <div className="lui-card p1__entry">
            <ListRow
              avatar="QR"
              title={s.entry.title}
              sub={s.entry.sub}
              chevron
              onClick={() => navigate(P.ticket(showId))}
            />
          </div>

          {s.timeline.length > 0 && (
            <>
          <div className="p1__gap-26" />
          <SectionHeader title="오늘 순서" aside={`${s.timeline.length}팀`} />
          <div className="lui-card p1__timeline">
            {s.timeline.map((slot) => (
              <div key={slot.at} className="p1-slot">
                <span className="p1-slot__time">
                  <span className="p1-slot__at">{slot.at}</span>
                  <span className="p1-slot__dur">{slot.dur}</span>
                </span>
                <span className="p1-slot__main">
                  {'now' in slot && slot.now && <span className="p1-slot__now">지금 무대</span>}
                  <span className="p1-slot__title">{slot.title}</span>
                  <span className="p1-slot__sub">{slot.sub}</span>
                </span>
              </div>
            ))}
          </div>

            </>
          )}

          {/* 운영진이 적어 둔 그대로. 번호도 부르는 사람도 지어내지 않습니다 */}
          {about && (
            <>
              <div className="p1__gap-26" />
              <SectionHeader title="공연 소개 · 셋리스트" />
              <p className="p1__about">{about}</p>
            </>
          )}

          {s.setlist.length > 0 && (
            <>
          <div className="p1__gap-26" />
          <SectionHeader title="셋리스트" aside={s.setlistOwner} />
          <div className="lui-card p1__setlist">
            {s.setlist.map((song) => (
              <div key={song.no} className="p1-song">
                <span className="p1-song__no">{song.no}</span>
                <span className="p1-song__title">{song.title}</span>
                <span className="p1-song__who">{song.who}</span>
              </div>
            ))}
          </div>

            </>
          )}

          {s.canDo.length > 0 && (
            <>
          <div className="p1__gap-26" />
          <SectionHeader title="이 공연에서 할 수 있는 것" />
          <div className="lui-card p1__cando">
            {s.canDo.map((row) => {
              const lock = 'lock' in row ? row.lock : undefined
              return (
                <ListRow
                  key={row.title}
                  avatar={row.initial}
                  title={row.title}
                  sub={row.sub}
                  className={lock ? 'lui-row--locked' : undefined}
                  slot={lock ? <span className="lui-pill lui-pill--soft">{lock}</span> : undefined}
                  chevron={!lock}
                  onClick={lock ? undefined : () => go(row.to)}
                />
              )
            })}
          </div>

            </>
          )}

          {SHAKE_ON && fresh && (
            <>
              <div className="p1__gap-26" />
              <SectionHeader title="공연에서 만난 사람" />
              <div className="lui-card p1__cando">
                <ListRow
                  title="맞대고 흔들어 친구 남기기"
                  sub="휴대폰을 맞대고 같이 흔들면 이 공연에서 만난 사람으로 남습니다"
                  chevron
                  onClick={() => navigate(P.liveShake(showId))}
                />
              </div>
            </>
          )}

          {sale && sale.shop.length > 0 && (
            <>
              <div className="p1__gap-26" />
              <SectionHeader title="굿즈 · 음료" />
              <ShopList items={sale.shop} limit={4} />
            </>
          )}

          <div className="p1__gap-26" />
          <SectionHeader title="공연장" aside="길찾기" onAside={() => setDirs(true)} />
          <div className="lui-card p1__venue">
            <ListRow
              title={s.venue.name}
              sub={s.venue.address}
              chevron
              onClick={() => setDirs(true)}
            />
          </div>

          {/* 할 말이 없으면 빈 줄을 두지 않습니다 */}
          {s.notice && (
            <>
              <div className="p1__gap-26" />
              <p className="p1__notice">{s.notice}</p>
            </>
          )}
          <div className="p1__gap-26" />
        </div>
      </div>

      <DirectionsSheet venue={s.venue} open={dirs} onClose={() => setDirs(false)} />
      <ShareShowSheet showId={showId} show={fresh} open={share} onClose={() => setShare(false)} />

      <div className="lui-bottombar">
        <Button block onClick={() => navigate(P.ticket(showId))}>
          입장 코드 열기
        </Button>
      </div>
    </Phone>
  )
}

export default P1ShowLive
