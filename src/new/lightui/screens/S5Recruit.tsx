import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import Phone from '../components/Phone.tsx'
import TopBar from '../components/TopBar.tsx'
import Stepper from '../components/Stepper.tsx'
import SummaryBox from '../components/SummaryBox.tsx'
import Button from '../components/Button.tsx'
import { P } from '../paths.ts'
import { NoServerError } from '../auth/bandyApi.ts'
import { saveRecruit } from '../clubs/recruits.ts'
import { recruitForm as f } from '../../mocks/bandyLight.ts'
import './S5Recruit.css'

const man = (n: number) => `${(n / 10000).toLocaleString('ko-KR')}만 원`

/**
 * 적다 만 모집 글. 「임시 저장」 이 눌러도 아무 일 없는 버튼이었습니다 —
 * 공연장과 팀 수와 소개까지 적다가 나가면 전부 날아갔습니다.
 */
const DRAFT_KEY = 'bandy.lightui.recruitDraft'

interface Draft {
  title: string
  date: string
  venue: string
  teams: number
  about: string
}

function readDraft(): Partial<Draft> {
  try {
    const raw = sessionStorage.getItem(DRAFT_KEY)
    return raw ? (JSON.parse(raw) as Partial<Draft>) : {}
  } catch {
    return {}
  }
}

function dropDraft() {
  try {
    sessionStorage.removeItem(DRAFT_KEY)
  } catch {
    /* 무시 */
  }
}

/**
 * S5 모집 글 쓰기 — Figma 208:2
 *
 * 「올리기」 가 **적은 글을 지우고** 나갔습니다. 임시 저장을 지우고
 * 동아리 목록으로 보내는 게 전부였고, 글은 아무 데도 안 올라갔습니다.
 * 올리는 단추가 지우는 단추였으니, 「임시 저장」 이 「올리기」 보다
 * 안전했습니다.
 *
 * 이제 서버에 남습니다 (`clubs/recruits.ts`). 못 올렸으면 **임시 저장을
 * 지우지 않습니다** — 올리기가 실패했는데 적은 것까지 없어지면 처음부터
 * 다시 적어야 합니다.
 */
const S5Recruit = () => {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  /** 고치기 — 교류 탭의 내 글에서 들어옵니다 */
  const editing = params.get('id') ?? ''

  const draft = readDraft()
  const [title, setTitle] = useState(draft.title ?? '')
  const [date, setDate] = useState(draft.date ?? '')
  const [venue, setVenue] = useState(draft.venue ?? f.venueOptions[0].id)
  const [teams, setTeams] = useState(draft.teams ?? f.teams.initial)
  const [about, setAbout] = useState(draft.about ?? '')
  // 「직접 잡은 공연장」 은 어디인지 적어야 합니다 — 고르기만 하면 공연장
  // 칸에 메뉴 이름이 들어갑니다 (공연 만들기에서 겪은 그것)
  const [place, setPlace] = useState('')
  const [saved, setSaved] = useState(false)
  const [posting, setPosting] = useState(false)
  const [failed, setFailed] = useState('')

  /**
   * 우리 팀을 뺀 나머지.
   *
   * `f.teams.joined` 는 적어 둔 값(2팀)이었습니다. 아무 동아리나 이
   * 화면을 열면 「현재 2팀」 이 떠서, 오지도 않은 팀이 두 팀 모여 있는
   * 것처럼 보였습니다. 글을 올리는 시점에 모인 팀은 **우리 하나**입니다.
   */
  const joined = 1
  const needMore = Math.max(teams - joined, 0)
  const ready = title.trim() !== '' && (venue !== 'own' || place.trim() !== '')

  const save = () => {
    try {
      sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ title, date, venue, teams, about }))
      setSaved(true)
      window.setTimeout(() => setSaved(false), 1800)
    } catch {
      /* 저장이 막힌 기기에서는 조용히 넘어갑니다 — 적던 것은 화면에 그대로 있습니다 */
    }
  }

  const post = () => {
    setFailed('')
    setPosting(true)
    void saveRecruit(
      {
        title: title.trim(),
        when: date.trim(),
        venueKind: venue === 'own' ? 'own' : 'bandy',
        venueName: venue === 'own' ? place.trim() : '',
        need: teams,
        joined,
        about: about.trim(),
      },
      editing || undefined,
    )
      .then(() => {
        // 올라간 뒤에만 지웁니다
        dropDraft()
        navigate(P.clubOps)
      })
      .catch((e) => {
        if (e instanceof NoServerError) {
          setFailed('지금 서버에 닿지 않아 올리지 못했어요. 적은 것은 그대로 있습니다.')
        } else if (e instanceof Error && e.message === 'no_club') {
          setFailed('동아리 운영진만 모집 글을 올릴 수 있어요.')
        } else {
          setFailed('올리지 못했어요. 적은 것은 그대로 있으니 잠시 뒤 다시 눌러 주세요.')
        }
      })
      .finally(() => setPosting(false))
  }

  return (
    <Phone>
      <TopBar back={P.clubOps} title={editing ? '모집 글 고치기' : '모집 글 쓰기'} />
      <div className="lui-body">
        <div className="s5">
          <div className="s5__gap-14" />

          <span className="s5__label">제목</span>
          <input
            className="lui-input"
            value={title}
            onChange={(ev) => setTitle(ev.target.value)}
            placeholder={f.title}
            maxLength={80}
          />

          <div className="s5__gap-14" />
          <span className="s5__label">공연 예정일</span>
          <input
            className="lui-input"
            value={date}
            onChange={(ev) => setDate(ev.target.value)}
            placeholder={f.datePlaceholder}
            maxLength={60}
          />

          <div className="s5__gap-14" />
          <span className="s5__label">공연장</span>
          <div className="lui-radios">
            {f.venueOptions.map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={`lui-radio${venue === opt.id ? ' lui-radio--on' : ''}`}
                onClick={() => setVenue(opt.id)}
                aria-pressed={venue === opt.id}
              >
                <span className="lui-radio__dot" />
                <span className="lui-radio__main">
                  <span className="lui-radio__title">{opt.title}</span>
                  <span className="lui-radio__sub">{opt.sub}</span>
                </span>
              </button>
            ))}
          </div>

          {venue === 'own' && (
            <>
              <div className="s5__gap-14" />
              <input
                className="lui-input"
                value={place}
                onChange={(ev) => setPlace(ev.target.value)}
                placeholder="예) 몽향 · 노원구 공릉동"
                maxLength={60}
              />
            </>
          )}

          <div className="s5__gap-14" />
          <span className="s5__label">필요한 팀 수</span>
          <div className="lui-card s5__teams">
            <div className="s5__teams-row">
              <div className="s5__teams-main">
                <span className="s5__teams-title">{f.teams.title}</span>
                <span className="s5__teams-sub">
                  우리 {joined}팀 · {needMore}팀 더 필요
                </span>
              </div>
              <Stepper value={teams} min={joined} max={8} onChange={setTeams} label="팀" />
            </div>
          </div>

          <div className="s5__gap-14" />
          <span className="s5__label">팀당 비용</span>
          <SummaryBox
            items={[
              { k: '밴디 참가비', v: `팀당 ${man(f.feePerTeam)}` },
              { k: '대관료', v: '0원' },
              {
                k: '예상 합계',
                v: `${teams}팀 × ${man(f.feePerTeam)} = ${man(teams * f.feePerTeam)}`,
                accent: true,
              },
            ]}
          />

          <div className="s5__gap-14" />
          <span className="s5__label">소개</span>
          <textarea
            className="lui-input"
            value={about}
            onChange={(ev) => setAbout(ev.target.value)}
            placeholder={f.aboutPlaceholder}
            maxLength={1000}
          />

          <div className="s5__gap-26" />
          <p className="s5__notice">{f.notice}</p>
        </div>
      </div>

      <div className="lui-bottombar s5__bottom">
        {failed && <p className="s5__failed">{failed}</p>}
        <div className="s5__pair">
          {/* 규칙 1 — 기본 버튼은 「올리기」 하나 */}
          <Button variant="ghost" onClick={save} disabled={posting}>
            {saved ? '저장했어요' : '임시 저장'}
          </Button>
          <Button disabled={!ready || posting} onClick={post}>
            {posting
              ? '올리는 중…'
              : editing
                ? '고친 것 올리기'
                : ready
                  ? '올리기'
                  : venue === 'own' && title.trim()
                    ? '공연장을 적어 주세요'
                    : '제목을 적어 주세요'}
          </Button>
        </div>
      </div>
    </Phone>
  )
}

export default S5Recruit
