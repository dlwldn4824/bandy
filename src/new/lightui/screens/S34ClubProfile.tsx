import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Phone from '../components/Phone.tsx'
import TopBar from '../components/TopBar.tsx'
import Button from '../components/Button.tsx'
import { P } from '../paths.ts'
import { useMembership } from '../auth/membership.ts'
import { callJoins, JoinApiError, NoServerError } from '../auth/bandyApi.ts'
import './S34ClubProfile.css'

/**
 * S34 동아리 소개 고치기 — 운영진만.
 *
 * 소개·인스타그램·유튜브·창단 연도를 동아리가 직접 적습니다. 전에는
 * 이름과 학교뿐이라, 찾기 화면에서 두 동아리를 가를 것이 없었습니다.
 *
 * **창단 연도는 「모르겠어요」 가 있습니다.** 꼭 받으면 모르는 사람이 아무
 * 해나 적고, 그게 그대로 「2008년 창단」 으로 남습니다. 비어 있는 편이
 * 틀린 것보다 낫습니다.
 */

interface Club {
  tagline: string
  intro: string
  instagram: string
  youtube: string
  foundedYear: number | null
}

const MESSAGES: Record<string, string> = {
  not_manager: '운영진만 고칠 수 있어요.',
  club_not_found: '동아리를 찾지 못했어요.',
}

const S34ClubProfile = () => {
  const navigate = useNavigate()
  const { membership, isManager } = useMembership()
  const clubId = membership?.kind === 'club' ? membership.clubId : ''

  const [tagline, setTagline] = useState('')
  const [intro, setIntro] = useState('')
  const [instagram, setInstagram] = useState('')
  const [youtube, setYoutube] = useState('')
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
        setTagline(data.club.tagline ?? '')
        setIntro(data.club.intro ?? '')
        setInstagram(data.club.instagram ?? '')
        setYoutube(data.club.youtube ?? '')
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

  const save = async () => {
    if (busy) return
    setErr('')
    setDone(false)
    setBusy(true)
    try {
      await callJoins('profile-save', {
        clubId,
        tagline: tagline.trim(),
        intro: intro.trim(),
        instagram: instagram.trim(),
        youtube: youtube.trim(),
        foundedYear: unknownYear ? null : year.trim() || null,
      })
      setDone(true)
    } catch (e) {
      if (e instanceof NoServerError) setErr('서버에 닿지 못했어요.')
      else if (e instanceof JoinApiError) setErr(MESSAGES[e.code] ?? '저장하지 못했어요.')
      else setErr('저장하지 못했어요.')
    }
    setBusy(false)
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
