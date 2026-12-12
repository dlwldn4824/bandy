import { useNavigate, useParams } from 'react-router-dom'
import Phone from '../components/Phone.tsx'
import TopBar from '../components/TopBar.tsx'
import TabBar from '../components/TabBar.tsx'
import SectionHeader from '../components/SectionHeader.tsx'
import Button from '../components/Button.tsx'
import { P } from '../paths.ts'
import { whenText } from '../shows/myTickets.ts'
import { getSession } from '../auth/kakao.ts'
import { setlistLines, useEventCrew } from '../shows/crew.ts'
import '../shows/crew.css'

/**
 * S37 내가 서는 공연 — **공연진이 보는 공연 정보.**
 *
 * 부원으로 들어온 사람은 공연이 열려도 셋리스트와 입장 시각을 볼 데가
 * 없었습니다. 운영진 화면에만 있어서, 서는 사람이 「몇 시에 와요?」 를
 * 대화방에서 다시 물었습니다.
 *
 * 여기 있는 것은 보는 것뿐입니다. 예매자 명단·입금 확인·정산으로 가는
 * 길은 두지 않습니다. 운영진이면 공연 상태 화면으로 가는 줄만 둡니다 —
 * 막는 쪽은 서버입니다(`event-crew`), 단추를 숨기는 것이 아닙니다.
 */
const S37CrewShow = () => {
  const navigate = useNavigate()
  const { showId = '' } = useParams()
  const { load, reload } = useEventCrew(showId)
  const myId = getSession()?.id ?? ''

  const show = load.state === 'ready' ? load.show : null
  // 서버는 명단을 그대로 줍니다. 그 중 내 줄을 찾는 것은 여기서 합니다.
  const myPart =
    load.state === 'ready' ? (load.crew.find((c) => c.userId === myId)?.part ?? '') : ''
  const songs = show ? setlistLines(show.description) : []

  return (
    <Phone>
      <TopBar back={P.tickets} title="내가 출연하는 공연" />
      <div className="lui-body">
        <div className="cw">
          <div className="cw__gap-14" />

          {load.state === 'loading' && <p className="cw__note">공연 정보를 불러오고 있어요.</p>}

          {load.state === 'denied' && (
            <p className="cw__bad" role="alert">
              {load.message}
            </p>
          )}

          {load.state === 'error' && (
            <>
              <p className="cw__bad" role="alert">
                {load.message}
              </p>
              <div className="cw__gap-14" />
              <Button variant="ghost" block onClick={reload}>
                다시 불러오기
              </Button>
            </>
          )}

          {load.state === 'ready' && show && (
            <>
              <p className="cw__title">{show.title || '이 공연'}</p>
              <p className="cw__when">
                {load.youAreCrew ? '내가 출연하는 공연' : '우리 동아리 공연'}
                {show.clubName ? ` · ${show.clubName}` : ''}
              </p>

              <div className="cw__gap-22" />
              <div className="lui-card cw-facts">
                <span className="cw-facts__row">
                  <span className="cw-facts__k">언제</span>
                  <span className="cw-facts__v">
                    {show.startsAt ? whenText(show.startsAt) : '아직 안 정했어요'}
                  </span>
                </span>
                {show.doorsAt && (
                  <span className="cw-facts__row">
                    <span className="cw-facts__k">입장</span>
                    <span className="cw-facts__v">{show.doorsAt}</span>
                  </span>
                )}
                <span className="cw-facts__row">
                  <span className="cw-facts__k">어디서</span>
                  <span className="cw-facts__v">
                    {show.venueName || '아직 안 정했어요'}
                    {show.venueAddress ? ` · ${show.venueAddress}` : ''}
                  </span>
                </span>
                {load.youAreCrew && myPart && (
                  <span className="cw-facts__row">
                    <span className="cw-facts__k">내 파트</span>
                    <span className="cw-facts__v">{myPart}</span>
                  </span>
                )}
              </div>

              <div className="cw__gap-26" />
              <SectionHeader
                title="셋리스트"
                aside={songs.length > 0 ? `${songs.length}곡` : undefined}
              />
              {songs.length === 0 ? (
                <p className="cw__note">
                  아직 셋리스트가 등록되지 않았습니다. 운영진이 「공연 정보 수정」 에서 등록하면
                  표시됩니다.
                </p>
              ) : (
                <ol className="cw-set">
                  {songs.map((song, i) => (
                    <li key={`${i}-${song}`}>
                      <span className="cw-set__no">{i + 1}</span>
                      <span>{song}</span>
                    </li>
                  ))}
                </ol>
              )}

              <div className="cw__gap-26" />
              <SectionHeader
                title="이 공연의 공연진"
                aside={load.crew.length > 0 ? `${load.crew.length}명` : undefined}
              />
              <div className="cw__list">
                {load.crew.length === 0 && (
                  <p className="cw__note">아직 공연진이 안 정해졌어요.</p>
                )}
                {load.crew.map((c) => (
                  <div key={c.id} className="lui-card cw-pick">
                    <span className="cw-pick__main">
                      <span className="cw-pick__name">{c.name || '이름 없음'}</span>
                      <span className="cw-pick__sub">{c.part || '파트 미정'}</span>
                    </span>
                  </div>
                ))}
              </div>

              {load.youAreManager && (
                <>
                  <div className="cw__gap-26" />
                  <Button variant="ghost" block onClick={() => navigate(P.showStage(showId))}>
                    공연 상태로 가기
                  </Button>
                </>
              )}

              <div className="cw__gap-14" />
              <p className="cw__note">
                예매자 명단과 입금 확인은 운영진만 볼 수 있어요.
              </p>
            </>
          )}

          <div className="cw__gap-26" />
        </div>
      </div>
      <TabBar active="ticket" />
    </Phone>
  )
}

export default S37CrewShow
