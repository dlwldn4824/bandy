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
import ShareShowSheet from '../share/ShareShowSheet.tsx'
import './P1ShowLive.css'

/**
 * P1 공연 정보 (예매 후) — Figma 293:2
 *
 * 어느 공연을 열어도 멜로딕 11.22 의 순서와 셋리스트가 나왔습니다. 12월
 * 부산 공연에도 「19:00 멜로딕 · 광운대 · 3곡」 에 「지금 무대」 까지
 * 붙어 있었습니다. 남의 순서를 빌려다 놓으면 관객이 그 시각에 맞춰 옵니다.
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
  const s = showLiveFor(showId)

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

          <div className="p1__gap-26" />
          <p className="p1__notice">{s.notice}</p>
        </div>
      </div>

      <DirectionsSheet venue={s.venue} open={dirs} onClose={() => setDirs(false)} />
      <ShareShowSheet showId={showId} open={share} onClose={() => setShare(false)} />

      <div className="lui-bottombar">
        <Button block onClick={() => navigate(P.ticket(showId))}>
          입장 코드 열기
        </Button>
      </div>
    </Phone>
  )
}

export default P1ShowLive
