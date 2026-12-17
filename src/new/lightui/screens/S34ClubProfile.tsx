import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Icon from '../components/Icon.tsx'
import Phone from '../components/Phone.tsx'
import TopBar from '../components/TopBar.tsx'
import Button from '../components/Button.tsx'
import { P } from '../paths.ts'
import { useGoBack } from '../useGoBack.ts'
import { useMembership } from '../auth/membership.ts'
import { callJoins, JoinApiError, NoServerError } from '../auth/bandyApi.ts'
import { shrink, uploadFailMessage } from '../photos.ts'
import { CLUB_KINDS } from '../clubs/kinds.ts'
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
  foundedYear: number | null
}

const MESSAGES: Record<string, string> = {
  not_manager: '운영진만 수정할 수 있습니다.',
  club_not_found: '동아리를 찾지 못했습니다.',
  too_many_requests: '요청이 너무 많습니다. 잠깐 뒤에 다시 눌러 주세요.',
}

/** 견줄 수 있게 한 줄로 — 저장할 때 보내는 모양과 같습니다 (앞뒤 공백은 뺍니다) */
function shapeOf(v: {
  logo: string
  cover: string
  tagline: string
  intro: string
  instagram: string
  youtube: string
  videos: { id: string; title?: string }[]
  year: string
  unknownYear: boolean
  kind: string
  size: string
}): string {
  return JSON.stringify([
    v.logo,
    v.cover,
    v.tagline.trim(),
    v.intro.trim(),
    v.instagram.trim(),
    v.youtube.trim(),
    v.videos.map((x) => [x.id, x.title ?? '']),
    v.unknownYear ? null : v.year.trim() || null,
    v.kind,
    v.size,
  ])
}

const S34ClubProfile = () => {
  const navigate = useNavigate()
  const goBack = useGoBack()
  const { membership, isManager } = useMembership()
  const clubId = membership?.clubId ?? ''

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
  const [year, setYear] = useState('')
  /** 창단을 모른다고 해 두면 연도 칸을 닫습니다 */
  const [unknownYear, setUnknownYear] = useState(false)
  // 만들 때 묻지 않던 항목 — 일찍 만든 동아리가 여기서 채웁니다
  const [kind, setKind] = useState('')
  const [size, setSize] = useState('')

  const [loaded, setLoaded] = useState(false)
  /** 저장된 값을 못 읽었는가. 못 읽은 채로 저장하면 빈 칸이 올라갑니다 */
  const [loadFailed, setLoadFailed] = useState(false)
  const [tries, setTries] = useState(0)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  // 유튜브에서 가져온 것 — 보여 주고 머뭅니다. 바로 나가면 무엇이 들어갔는지 모릅니다
  const [pulled, setPulled] = useState('')
  /**
   * 마지막으로 서버와 맞춘 값. 지금 적힌 것이 이것과 같으면 저장할 것이
   * 없으니 버튼을 닫아 둡니다 — 저장하고 나서도 버튼이 그대로 눌리면
   * 됐는지 안 됐는지 알 수 없습니다.
   */
  const [saved, setSaved] = useState('')

  useEffect(() => {
    if (!clubId) return
    let alive = true
    void (async () => {
      try {
        const data = await callJoins<{ club: Club; basics?: { category: string; size: number | null } }>('profile', { clubId })
        if (!alive) return
        setLogo(data.club.logoUrl ?? '')
        setCover(data.club.coverUrl ?? '')
        setTagline(data.club.tagline ?? '')
        setIntro(data.club.intro ?? '')
        setInstagram(data.club.instagram ?? '')
        setYoutube(data.club.youtube ?? '')
        setVideos(Array.isArray(data.club.videos) ? data.club.videos : [])
        setYear(data.club.foundedYear ? String(data.club.foundedYear) : '')
        /*
          창단을 한 번도 안 적은 동아리에 「모르겠어요」 가 켜져 있었습니다.
          서버는 안 적은 것도 모른다고 한 것도 null 로 주는데, 그걸 전부
          「모른다고 골랐다」 로 읽었습니다. 켠 적 없는 체크는 켜 두지 않습니다.
        */
        setUnknownYear(false)
        const k0 = data.basics?.category ?? ''
        const n0 = data.basics?.size ? String(data.basics.size) : ''
        setKind(k0)
        setSize(n0)
        setSaved(
          shapeOf({
            logo: data.club.logoUrl ?? '',
            cover: data.club.coverUrl ?? '',
            tagline: data.club.tagline ?? '',
            intro: data.club.intro ?? '',
            instagram: data.club.instagram ?? '',
            youtube: data.club.youtube ?? '',
            videos: Array.isArray(data.club.videos) ? data.club.videos : [],
            year: data.club.foundedYear ? String(data.club.foundedYear) : '',
            unknownYear: false,
            kind: k0,
            size: n0,
          }),
        )
        setLoadFailed(false)
        setLoaded(true)
      } catch {
        /*
          못 읽었으면 빈 칸으로 시작하지 않습니다.

          전에는 빈 칸을 그대로 보여 주고 저장도 열어 뒀습니다. 그 상태로
          저장을 누르면 적어 둔 소개와 링크가 빈 값으로 덮였습니다. 연결이
          잠깐 끊긴 것만으로 동아리 소개가 사라지는 길이었습니다.
        */
        if (alive) setLoadFailed(true)
      }
    })()
    return () => {
      alive = false
    }
  }, [clubId, tries])

  if (!membership || !isManager) {
    return (
      <Phone>
        <TopBar title="동아리 소개" fallback={P.console} />
        <div className="lui-body">
          <p className="s34__none">동아리 운영진만 수정할 수 있습니다.</p>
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
    setUploading(which)
    try {
      const image = await shrink(file)
      const data = await callJoins<{ url: string }>('club-image', { clubId, image })
      if (which === 'logo') setLogo(data.url)
      else setCover(data.url)
    } catch (e) {
      if (e instanceof NoServerError) setErr('서버에 연결하지 못했습니다.')
      else setErr(uploadFailMessage(e, which === 'logo' ? '로고' : '표지'))
    }
    setUploading('')
  }

  const now = shapeOf({ logo, cover, tagline, intro, instagram, youtube, videos, year, unknownYear, kind, size })
  /** 고친 것이 있는가 */
  const dirty = loaded && now !== saved

  const save = async (autofill = false) => {
    if (busy || (!dirty && !autofill)) return
    setErr('')
    setPulled('')
    setBusy(true)
    try {
      const res = await callJoins<{ club: Club; filled?: string[] }>('profile-save', {
        ...(autofill ? { autofill: true } : {}),
        clubId,
        logoUrl: logo,
        coverUrl: cover,
        tagline: tagline.trim(),
        intro: intro.trim(),
        instagram: instagram.trim(),
        youtube: youtube.trim(),
        videos,
        foundedYear: unknownYear ? null : year.trim() || null,
        ...(kind ? { category: kind } : {}),
        memberCount: size ? Number(size) : null,
      })
      const filled = res.filled ?? []
      if (filled.length > 0) {
        const c = res.club
        const nextLogo = c.logoUrl ?? logo
        const nextIntro = c.intro ?? intro
        const nextVideos = Array.isArray(c.videos) ? c.videos : videos
        setLogo(nextLogo)
        setIntro(nextIntro)
        setVideos(nextVideos)
        setSaved(shapeOf({ logo: nextLogo, cover, tagline, intro: nextIntro, instagram, youtube, videos: nextVideos, year, unknownYear, kind, size }))
        setPulled(`유튜브에서 가져와 저장했습니다: ${filled.join(' · ')}. 수정할 곳이 있으면 수정한 뒤 다시 저장해 주세요.`)
        setBusy(false)
        return
      }
      if (autofill) {
        setSaved(now)
        setPulled('가져올 것이 없었습니다. 채널 주소가 맞는지, 이미 칸이 채워져 있지 않은지 확인해 주세요.')
        setBusy(false)
        return
      }
      // 보낸 값이 이제 서버의 값입니다
      setSaved(now)
      // 공연을 고쳤을 때처럼, 저장하면 고친 것이 보이는 자리로 나갑니다
      goBack(P.club(clubId))
      return
    } catch (e) {
      if (e instanceof NoServerError) setErr('서버에 연결하지 못했습니다.')
      else if (e instanceof JoinApiError) setErr(MESSAGES[e.code] ?? '저장하지 못했습니다.')
      else setErr('저장하지 못했습니다.')
    }
    setBusy(false)
  }

  return (
    <Phone>
      <TopBar title="동아리 소개" fallback={P.console} />
      <div className="lui-body">
        <div className="s34">
          <h1 className="s34__title">{membership.clubName}</h1>
          <p className="s34__lead">
            찾기 화면과 동아리 페이지에 그대로 표시됩니다. 비워 두시면 표시되지 않습니다.
          </p>

          {/* 학교 인증은 공연이 아니라 동아리에 붙는 것이라 여기 둡니다.
              전에는 공연 관리 화면에 있어서 공연을 올리는 데 필요한 것처럼
              보였습니다 */}
          <button
            type="button"
            className="s34__school"
            onClick={() => navigate(P.schoolVerify)}
          >
            <span className="s34__school-main">
              <span className="s34__school-title">
                {membership.verified ? '학교 인증됨' : '학교 메일로 인증하기'}
              </span>
              <span className="s34__school-sub">
                {membership.verified
                  ? `${membership.verifiedDomain ? `@${membership.verifiedDomain} 메일로 확인했습니다. ` : ''}동아리 페이지의 학교 이름 옆에 배지가 표시됩니다.`
                  : '동아리에 등록한 학교의 메일로 확인하면, 동아리 페이지의 학교 이름 옆에 「학교 인증」 배지가 표시됩니다.'}
              </span>
            </span>
            <Icon name="chevron-right" size={16} />
          </button>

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
              사진 삭제
            </button>
          )}

          <label className="lui-field">
            <span className="lui-field__label">한 줄 소개</span>
            <input
              className="lui-input"
              value={tagline}
              maxLength={60}
              onChange={(e) => setTagline(e.target.value)}
              placeholder="노원에서 활동하는 밴드"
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
              placeholder="@아이디 또는 주소"
              autoCapitalize="off"
              autoCorrect="off"
            />
          </label>

          <label className="lui-field">
            <span className="lui-field__label">유튜브</span>
            <input
              className="lui-input"
              value={youtube}
              onChange={(e) => setYoutube(e.target.value)}
              placeholder="@아이디 또는 주소"
              autoCapitalize="off"
              autoCorrect="off"
            />
          </label>
          {/* 채널만 적으면 최근 영상 · 소개 · 프로필 사진으로 빈 칸을 채웁니다 */}
          {youtube.trim() && (
            <button type="button" className="s34__pull" disabled={busy} onClick={() => void save(true)}>
              {busy ? '가져오는 중…' : '유튜브에서 영상 · 소개 · 로고 가져오기'}
            </button>
          )}
          {pulled && <p className="s34__pulled">{pulled}</p>}

          {/* 대표 영상. 유튜브를 끼워 넣지 않고 썸네일만 겁니다 — 끼워 넣으면
              동아리 페이지를 연 사람이 전부 유튜브에 기록됩니다. 맨 앞 영상은
              표지 사진이 없을 때 표지로도 씁니다. */}
          <div className="s34__videos">
            <span className="lui-field__label">대표 영상</span>
            <p className="s34__hint">
              유튜브 주소를 붙여 넣으세요. 여섯 개까지 등록할 수 있고, 맨 앞 영상이 표지가 됩니다.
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
            <span className="lui-field__label">동아리 종류</span>
            <div className="s34__kinds">
              {CLUB_KINDS.map((k) => (
                <button
                  key={k.id}
                  type="button"
                  className={`s34__kind${kind === k.id ? ' s34__kind--on' : ''}`}
                  aria-pressed={kind === k.id}
                  onClick={() => setKind(k.id)}
                >
                  {k.label}
                </button>
              ))}
            </div>
          </div>

          <label className="lui-field">
            <span className="lui-field__label">규모 (대략)</span>
            <input
              className="lui-input"
              inputMode="numeric"
              value={size}
              onChange={(e) => setSize(e.target.value.replace(/\D/g, '').slice(0, 4))}
              placeholder="25"
            />
          </label>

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
              모르겠습니다
            </button>
          </div>

          <p className="s34__note">
            링크는 인스타그램·유튜브 주소만 받습니다. 소개에 걸린 링크를 누르는 사람은 그게
            이 동아리 계정이라고 믿고 누릅니다.
          </p>
        </div>
      </div>

      <div className="lui-bottombar lui-bottombar--stack">
        {loadFailed && (
          <p className="s34__loadfail" role="alert">
            저장된 소개를 불러오지 못했습니다. 다시 불러오기 전에는 저장할 수 없습니다.{' '}
            <button
              type="button"
              className="s34__retry"
              onClick={() => {
                setLoadFailed(false)
                setTries((n) => n + 1)
              }}
            >
              다시 불러오기
            </button>
          </p>
        )}
        {/*
          저장 결과는 버튼 바로 위에 적습니다.

          전에는 스크롤되는 본문 맨 아래에 회색 작은 글씨로 「저장했습니다」
          한 줄이 떴습니다. 버튼은 화면 아래에 붙어 있고 그 글씨는 버튼
          뒤에 가려서, 저장이 됐는데도 눌러도 아무 일이 없는 것처럼 보였습니다.
        */}
        {err && (
          <p className="s34__said s34__said--bad" role="alert">
            {err}
          </p>
        )}
        {/* 고친 것이 있을 때만 열립니다. 저장하면 다음에 고칠 때까지 닫힙니다 */}
        <Button block disabled={!dirty || busy} onClick={() => void save()}>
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
