import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Phone from '../components/Phone.tsx'
import TopBar from '../components/TopBar.tsx'
import Button from '../components/Button.tsx'
import { P } from '../paths.ts'
import { useMembership } from '../auth/membership.ts'
import { callJoins, JoinApiError, NoServerError } from '../auth/bandyApi.ts'
import { shrink, uploadFailMessage } from '../photos.ts'
import './S34ClubProfile.css'

/**
 * S34 동아리 소개 고치기 — 운영진만.
 *
 * 소개·인스타그램·유튜브·창단 연도를 동아리가 직접 적습니다. 전에는
 * 이름과 학교뿐이라, 찾기 화면에서 두 동아리를 가를 것이 없었습니다.
 *
 * 창단 연도는 「모르겠어요」 가 있습니다. 꼭 받으면 모르는 사람이 아무
 * 해나 적고, 그게 그대로 「2008년 창단」 으로 남습니다. 비어 있는 편이
 * 틀린 것보다 낫습니다.
 */

/**
 * 붙여 넣은 유튜브 주소에서 영상 id 만 뽑습니다.
 *
 * watch?v=…, youtu.be/…, /shorts/…, /embed/… 을 받습니다. id 는 열한
 * 자입니다. 주소를 통째로 두지 않는 까닭은, 썸네일과 링크를 화면이
 * 지어야 남의 주소가 섞여 들어올 자리가 없기 때문입니다.
 */
function videoIdFrom(raw: string): string {
  const t = raw.trim()
  if (/^[A-Za-z0-9_-]{11}$/.test(t)) return t
  const m = t.match(/(?:v=|youtu\.be\/|\/shorts\/|\/embed\/)([A-Za-z0-9_-]{11})/)
  return m ? m[1] : ''
}

interface Club {
  logoUrl: string
  coverUrl: string
  tagline: string
  intro: string
  instagram: string
  youtube: string
  videos?: { id: string; title?: string }[]
  /** 적어 둔 채널에서 서버가 받아 온 최근 영상 */
  channelVideos?: { id: string; title?: string }[]
  channelTitle?: string
  youtubeChannelId?: string
  foundedYear: number | null
}

/** 저장한 뒤 서버가 알려 주는 채널 소식 */
interface YoutubeNews {
  state: string
  channelTitle?: string
  videoCount?: number
}

const MESSAGES: Record<string, string> = {
  not_manager: '운영진만 고칠 수 있어요.',
  club_not_found: '동아리를 찾지 못했어요.',
  // 못 알아본 주소는 왜 못 알아봤는지 말해 줍니다
  youtube_not_youtube: '유튜브 채널 주소를 넣어 주세요. 예: youtube.com/@yourband',
  instagram_not_instagram: '인스타그램 주소를 넣어 주세요. 예: instagram.com/yourband',
  youtube_not_set: '먼저 유튜브 채널 주소를 적고 저장해 주세요.',
  youtube_unreachable: '유튜브에 닿지 못했어요. 잠시 뒤에 다시 눌러 주세요.',
}

const S34ClubProfile = () => {
  const navigate = useNavigate()
  const { membership, isManager } = useMembership()
  const clubId = membership?.kind === 'club' ? membership.clubId : ''

  const [logo, setLogo] = useState('')
  const [cover, setCover] = useState('')
  /** 어느 사진을 올리는 중인지. 두 칸이 같은 말을 쓰면 둘 다 흐려집니다 */
  const [uploading, setUploading] = useState<'logo' | 'cover' | ''>('')
  const [tagline, setTagline] = useState('')
  const [intro, setIntro] = useState('')
  const [instagram, setInstagram] = useState('')
  const [youtube, setYoutube] = useState('')
  const [videos, setVideos] = useState<{ id: string; title?: string }[]>([])
  const [videoBox, setVideoBox] = useState('')
  /** 채널에서 받아 온 영상 — 운영진이 고른 것이 아니라 저절로 올라온 것 */
  const [fromChannel, setFromChannel] = useState<{ id: string; title?: string }[]>([])
  const [channelName, setChannelName] = useState('')
  const [news, setNews] = useState<YoutubeNews | null>(null)
  const [pulling, setPulling] = useState(false)
  const [year, setYear] = useState('')
  /** 창단을 모른다고 해 두면 연도 칸을 닫습니다 */
  const [unknownYear, setUnknownYear] = useState(false)

  const [loaded, setLoaded] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [done, setDone] = useState(false)

  useEffect(() => {
    if (!clubId) return
    let alive = true
    void (async () => {
      try {
        const data = await callJoins<{ club: Club }>('profile', { clubId })
        if (!alive) return
        setLogo(data.club.logoUrl ?? '')
        setCover(data.club.coverUrl ?? '')
        setTagline(data.club.tagline ?? '')
        setIntro(data.club.intro ?? '')
        setInstagram(data.club.instagram ?? '')
        setYoutube(data.club.youtube ?? '')
        setVideos(Array.isArray(data.club.videos) ? data.club.videos : [])
        setFromChannel(Array.isArray(data.club.channelVideos) ? data.club.channelVideos : [])
        setChannelName(data.club.channelTitle ?? '')
        setYear(data.club.foundedYear ? String(data.club.foundedYear) : '')
        setUnknownYear(data.club.foundedYear === null)
      } catch {
        // 서버가 없으면 빈 칸으로 시작합니다 — 적는 것 자체는 막지 않습니다
      }
      if (alive) setLoaded(true)
    })()
    return () => {
      alive = false
    }
  }, [clubId])

  if (!membership || membership.kind !== 'club' || !isManager) {
    return (
      <Phone>
        <TopBar title="동아리 소개" back={P.console} />
        <div className="lui-body">
          <p className="s34__none">동아리 운영진만 고칠 수 있어요.</p>
        </div>
      </Phone>
    )
  }

  /**
   * 고른 자리에서 바로 올립니다.
   *
   * 저장할 때 한꺼번에 보내면, 사진 때문에 실패했는지 소개 때문인지
   * 모른 채 전부 날립니다. 올린 사진의 주소만 들고 있다가 저장합니다.
   */
  const pick = async (which: 'logo' | 'cover', file: File | undefined) => {
    if (!file || uploading) return
    setErr('')
    setDone(false)
    setUploading(which)
    try {
      const image = await shrink(file)
      const data = await callJoins<{ url: string }>('club-image', { clubId, image })
      if (which === 'logo') setLogo(data.url)
      else setCover(data.url)
    } catch (e) {
      if (e instanceof NoServerError) setErr('서버에 닿지 못했어요.')
      else setErr(uploadFailMessage(e, which === 'logo' ? '로고' : '표지'))
    }
    setUploading('')
  }

  const save = async () => {
    if (busy) return
    setErr('')
    setDone(false)
    setBusy(true)
    setNews(null)
    try {
      const data = await callJoins<{ club: Club; youtube?: YoutubeNews }>('profile-save', {
        clubId,
        logoUrl: logo,
        coverUrl: cover,
        tagline: tagline.trim(),
        intro: intro.trim(),
        instagram: instagram.trim(),
        youtube: youtube.trim(),
        videos,
        foundedYear: unknownYear ? null : year.trim() || null,
      })
      /*
        저장한 자리에서 채널 소식을 보여 줍니다. 「저장했습니다」 만
        뜨면, 유튜브를 적은 사람은 무슨 일이 생겼는지 모른 채 나갑니다.
      */
      setNews(data.youtube ?? null)
      setYoutube(data.club?.youtube ?? youtube.trim())
      setFromChannel(Array.isArray(data.club?.channelVideos) ? data.club.channelVideos : [])
      setChannelName(data.club?.channelTitle ?? '')
      setDone(true)
    } catch (e) {
      if (e instanceof NoServerError) setErr('서버에 닿지 못했어요.')
      else if (e instanceof JoinApiError) setErr(MESSAGES[e.code] ?? '저장하지 못했어요.')
      else setErr('저장하지 못했어요.')
    }
    setBusy(false)
  }

  /** 저절로 받아 오는 것은 하루에 한 번입니다. 방금 올린 영상을 지금 올릴 길 */
  const pullNow = async () => {
    if (pulling) return
    setErr('')
    setDone(false)
    setPulling(true)
    try {
      const data = await callJoins<{ club: Club; youtube?: YoutubeNews }>('youtube-refresh', { clubId })
      setNews(data.youtube ?? null)
      setFromChannel(Array.isArray(data.club?.channelVideos) ? data.club.channelVideos : [])
      setChannelName(data.club?.channelTitle ?? '')
    } catch (e) {
      if (e instanceof NoServerError) setErr('서버에 닿지 못했어요.')
      else if (e instanceof JoinApiError) setErr(MESSAGES[e.code] ?? '영상을 받아 오지 못했어요.')
      else setErr('영상을 받아 오지 못했어요.')
    }
    setPulling(false)
  }

  return (
    <Phone>
      <TopBar title="동아리 소개" back={P.console} />
      <div className="lui-body">
        <div className="s34">
          <h1 className="s34__title">{membership.clubName}</h1>
          <p className="s34__lead">
            찾기 화면과 동아리 페이지에 이대로 섭니다. 비워 두면 안 보입니다.
          </p>

          <div className="s34__photos">
            <label className={`s34__cover${cover ? ' s34__cover--has' : ''}`}>
              {cover && <img src={cover} alt="" />}
              <span className="s34__photo-word">
                {uploading === 'cover' ? '올리는 중…' : cover ? '표지 바꾸기' : '표지 사진'}
              </span>
              <input
                type="file"
                accept="image/*"
                onChange={(e) => void pick('cover', e.target.files?.[0])}
              />
            </label>

            <label className="s34__logo">
              {logo ? <img src={logo} alt="" /> : <span>{membership.clubName.slice(0, 1)}</span>}
              <span className="s34__photo-word">
                {uploading === 'logo' ? '올리는 중…' : '로고'}
              </span>
              <input
                type="file"
                accept="image/*"
                onChange={(e) => void pick('logo', e.target.files?.[0])}
              />
            </label>
          </div>

          {(logo || cover) && (
            <button
              type="button"
              className="s34__drop"
              onClick={() => {
                setLogo('')
                setCover('')
              }}
            >
              사진 떼기
            </button>
          )}

          <label className="lui-field">
            <span className="lui-field__label">한 줄 소개</span>
            <input
              className="lui-input"
              value={tagline}
              maxLength={60}
              onChange={(e) => setTagline(e.target.value)}
              placeholder="노원에서 치는 밴드"
            />
          </label>

          <label className="lui-field">
            <span className="lui-field__label">소개</span>
            <textarea
              className="lui-input s34__area"
              value={intro}
              maxLength={1000}
              rows={5}
              onChange={(e) => setIntro(e.target.value)}
              placeholder="어떤 음악을 하는지, 언제 합주하는지, 신입은 언제 받는지."
            />
            <span className="s34__count">{intro.length} / 1000</span>
          </label>

          <label className="lui-field">
            <span className="lui-field__label">인스타그램</span>
            <input
              className="lui-input"
              value={instagram}
              onChange={(e) => setInstagram(e.target.value)}
              placeholder="instagram.com/yourband"
              autoCapitalize="off"
              autoCorrect="off"
            />
            <p className="s34__hint">동아리 페이지에 링크로 섭니다. 포스터는 아래 공연 관리에서 올립니다.</p>
          </label>

          {/* 적으면 무슨 일이 생기는지 **적는 자리에서** 보여 줍니다. 전에는
              적어도 아무 일이 안 생겼으니, 적을 이유가 없는 칸이었습니다 */}
          <label className="lui-field">
            <span className="lui-field__label">유튜브 채널</span>
            <input
              className="lui-input"
              value={youtube}
              onChange={(e) => setYoutube(e.target.value)}
              placeholder="youtube.com/@yourband"
              autoCapitalize="off"
              autoCorrect="off"
            />
            <p className="s34__hint">
              채널 주소를 적어 두면 <b>최근 영상이 동아리 페이지에 저절로 올라옵니다.</b> 하루에
              한 번 새로 받아 옵니다.
            </p>
          </label>

          {/* 받아 온 영상. 운영진이 고른 것과 섞지 않습니다 — 어느 것이
              고른 것인지 알 수 없으면 고르는 일이 뜻을 잃습니다 */}
          {(fromChannel.length > 0 || news) && (
            <div className="s34__channel">
              {news?.state === 'unreachable' && (
                <p className="s34__hint">
                  유튜브에 닿지 못했어요. 주소는 저장했으니 아래 「지금 받아 오기」 를 눌러
                  보세요.
                </p>
              )}
              {news?.state === 'no_channel' && (
                <p className="s34__hint">
                  그 주소에서 채널을 찾지 못했어요. 유튜브에서 동아리 채널을 열고 주소창에 뜬
                  주소를 그대로 붙여 넣어 주세요.
                </p>
              )}
              {fromChannel.length > 0 && (
                <>
                  <p className="s34__hint">
                    {channelName ? `${channelName} 채널에서 받아 온 ` : '채널에서 받아 온 '}
                    최근 영상 {fromChannel.length}개가 동아리 페이지에 올라 있어요.
                  </p>
                  <div className="s34__vlist">
                    {fromChannel.map((v) => (
                      <div key={v.id} className="s34-v s34-v--auto">
                        <img
                          className="s34-v__thumb"
                          src={`https://i.ytimg.com/vi/${v.id}/mqdefault.jpg`}
                          alt=""
                          loading="lazy"
                        />
                        <span className="s34-v__name">{v.title || '제목 없음'}</span>
                      </div>
                    ))}
                  </div>
                </>
              )}
              <button type="button" className="s34__pull" disabled={pulling} onClick={() => void pullNow()}>
                {pulling ? '받아 오는 중…' : '지금 받아 오기'}
              </button>
            </div>
          )}

          {/* 대표 영상. 유튜브를 끼워 넣지 않고 썸네일만 겁니다 — 끼워 넣으면
              동아리 페이지를 연 사람이 전부 유튜브에 기록됩니다. 맨 앞 영상은
              표지 사진이 없을 때 표지로도 씁니다. */}
          <div className="s34__videos">
            <span className="lui-field__label">대표 영상</span>
            <p className="s34__hint">
              먼저 보여 줄 영상을 고릅니다. 여섯 개까지 등록할 수 있고, 맨 앞 영상이 표지가
              됩니다. 안 고르면 채널에서 받아 온 최근 영상이 그 자리에 섭니다.
            </p>
            {videos.length > 0 && (
              <div className="s34__vlist">
                {videos.map((v, i) => (
                  <div key={v.id} className="s34-v">
                    <img
                      className="s34-v__thumb"
                      src={`https://i.ytimg.com/vi/${v.id}/mqdefault.jpg`}
                      alt=""
                    />
                    <input
                      className="s34-v__title"
                      value={v.title ?? ''}
                      onChange={(e) =>
                        setVideos(videos.map((x, k) => (k === i ? { ...x, title: e.target.value } : x)))
                      }
                      placeholder="영상 제목"
                    />
                    <button
                      type="button"
                      className="s34-v__drop"
                      onClick={() => setVideos(videos.filter((_, k) => k !== i))}
                      aria-label="빼기"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            )}
            {videos.length < 6 && (
              <div className="s34__vadd">
                <input
                  className="lui-input"
                  value={videoBox}
                  onChange={(e) => setVideoBox(e.target.value)}
                  placeholder="https://youtu.be/…"
                  autoCapitalize="off"
                  autoCorrect="off"
                />
                <button
                  type="button"
                  className="s34__vbtn"
                  onClick={() => {
                    const id = videoIdFrom(videoBox)
                    if (!id || videos.some((v) => v.id === id)) {
                      setVideoBox('')
                      return
                    }
                    setVideos([...videos, { id, title: '' }])
                    setVideoBox('')
                  }}
                >
                  등록
                </button>
              </div>
            )}
          </div>

          <div className="lui-field">
            <span className="lui-field__label">창단</span>
            <input
              className="lui-input"
              inputMode="numeric"
              value={unknownYear ? '' : year}
              disabled={unknownYear}
              onChange={(e) => setYear(e.target.value.replace(/\D/g, '').slice(0, 4))}
              placeholder="2019"
            />
            {/* 모르는 것을 모른다고 적을 수 있어야 합니다 */}
            <button
              type="button"
              className={`s34__unknown${unknownYear ? ' s34__unknown--on' : ''}`}
              onClick={() => setUnknownYear((v) => !v)}
            >
              <span className="s34__box">{unknownYear ? '✓' : ''}</span>
              모르겠어요
            </button>
          </div>

          {err && <p className="s34__err">{err}</p>}
          {done && <p className="s34__done">저장했습니다.</p>}

          <p className="s34__note">
            링크는 인스타그램·유튜브 주소만 받습니다. 소개에 걸린 링크를 누르는 사람은 그게
            이 동아리 계정이라고 믿고 누릅니다.
          </p>
        </div>
      </div>

      <div className="lui-bottombar lui-bottombar--stack">
        <Button block disabled={!loaded || busy} onClick={save}>
          {busy ? '저장하는 중…' : '저장'}
        </Button>
        <button type="button" className="s34__cancel" onClick={() => navigate(P.console)}>
          돌아가기
        </button>
      </div>
    </Phone>
  )
}

export default S34ClubProfile
