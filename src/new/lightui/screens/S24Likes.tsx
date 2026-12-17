import { useNavigate } from 'react-router-dom'
import Phone from '../components/Phone.tsx'
import TopBar from '../components/TopBar.tsx'
import ListRow from '../components/ListRow.tsx'
import Button from '../components/Button.tsx'
import Icon from '../components/Icon.tsx'
import { P } from '../paths.ts'
import { useLikes } from '../likes.ts'
import { useLikedShows } from '../shows/likedShows.ts'
import './S24Likes.css'

/**
 * S24 찜한 공연.
 *
 * 마이에 「찜한 공연 5」 라는 줄이 있었는데 누르면 **내 티켓**으로 갔습니다.
 * 찜한 것을 모아 보는 자리가 아예 없었던 탓입니다 — 하트는 홈과 공연
 * 상세에서 누를 수 있는데, 누른 다음 다시 찾아갈 길이 없었습니다.
 *
 * 여기서 찜을 풀 수도 있습니다. 거는 자리만 있고 푸는 자리가 없으면
 * 잘못 누른 것을 되돌릴 데가 없습니다.
 */
const S24Likes = () => {
  const navigate = useNavigate()
  const { likes, toggleLike } = useLikes()
  const load = useLikedShows(likes)

  return (
    <Phone>
      <TopBar fallback={P.me} title="찜한 공연" />
      <div className="lui-body">
        <div className="s24">
          {likes.length === 0 ? (
            <div className="lui-card s24-empty">
              <p className="s24-empty__title">아직 찜한 공연이 없습니다</p>
              <p className="s24-empty__body">
                공연 포스터의 하트를 누르시면 이 목록에 저장됩니다. 예매가 열렸을 때 다시
                찾기 쉽습니다.
              </p>
              <Button variant="ghost" onClick={() => navigate(P.home)}>
                공연 둘러보기
              </Button>
            </div>
          ) : load.state === 'loading' ? (
            <p className="s24__note">불러오는 중…</p>
          ) : (
            <>
              <div className="lui-card s24__list">
                {load.shows.map((show) => (
                  <ListRow
                    key={show.id}
                    avatar={
                      show.poster ? (
                        <img src={show.poster} alt="" />
                      ) : (
                        <span className="s24__noposter" aria-hidden />
                      )
                    }
                    title={show.title}
                    sub={show.sub}
                    slot={
                      <button
                        type="button"
                        className="s24__unlike"
                        aria-label={`${show.title} 찜 풀기`}
                        onClick={() => toggleLike(show.id)}
                      >
                        <Icon name="heart" size={18} />
                      </button>
                    }
                    slotInteractive
                    onClick={() => navigate(P.show(show.id))}
                  />
                ))}
              </div>
              {/*
                찜은 공연 id 만 기기에 남습니다. 공연이 지워졌거나 서버가 안
                닿으면 그 id 로 그릴 것이 없습니다 — 숫자만 줄어들면 찜이
                풀린 줄 알게 되니 몇 개가 안 보이는지 적습니다.
              */}
              {load.missing > 0 && (
                <p className="s24__note">
                  {load.missing}개는 지금 불러오지 못했습니다. 공연이 내려갔거나 잠시 연결이
                  안 되는 중입니다.
                </p>
              )}
            </>
          )}
        </div>
      </div>
    </Phone>
  )
}

export default S24Likes
