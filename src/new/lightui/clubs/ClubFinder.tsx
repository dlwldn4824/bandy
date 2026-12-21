import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Face from '../components/Face.tsx'
import JoinAskSheet from './JoinAskSheet.tsx'
import { P } from '../paths.ts'
import { clubPlace, findClubs } from '../../mocks/auth.ts'
import { useClubDirectoryLoad } from './directory.ts'
import { rememberClubJoin } from '../auth/clubJoin.ts'
import { getSession } from '../auth/kakao.ts'
import { hasAuthToken } from '../auth/bandyApi.ts'
import './ClubFinder.css'

/**
 * 동아리 탭 맨 위의 찾기 칸 — 찾고, 신청하고, 없으면 만드는 것까지 한 자리에서.
 *
 * 전에는 찾기는 검색 탭, 신청은 「동아리 찾기」 화면, 만들기는 내 정보 맨
 * 아래에 따로 있었습니다. 사람들이 「어떻게 등록하는지 모르겠다」 고 했습니다.
 * 이제 동아리 탭에서 이름을 적으면 그 자리에 동아리가 뜨고, 줄마다
 * 「가입 신청」 이 붙고, 없으면 만들기가 뜹니다.
 */
export default function ClubFinder({ myRoles }: { myRoles: Map<string, 'manager' | 'member'> }) {
  const navigate = useNavigate()
  const [q, setQ] = useState('')
  const typed = q.trim()
  const { clubs: every, loading } = useClubDirectoryLoad(undefined, !typed)
  const found = useMemo(() => (typed ? findClubs('', typed, every).slice(0, 6) : []), [typed, every])
  const [sending, setSending] = useState('')
  // 참여 코드처럼 생겼는가 — 영문 · 숫자만, 여섯 글자 이상
  const codeLike = /^[A-Za-z0-9]{6,}$/.test(typed)

  const [ask, setAsk] = useState<{ id: string; name: string; school: string | null } | null>(null)

  const join = (club: { id: string; name: string; school: string | null }) => {
    if (!hasAuthToken()) return navigate(P.start())
    const me = getSession()
    // 운영진은 신청함에서 실명을 보고 받습니다 — 이름이 없으면 내 정보부터
    if (!me?.nickname?.trim() || !me?.realName?.trim()) return navigate(P.onboarding('club'))
    setAsk(club)
  }

  const send = async () => {
    if (!ask || sending) return
    const club = ask
    setAsk(null)
    setSending(club.id)
    const result = await rememberClubJoin({
      kind: 'join',
      clubId: club.id,
      clubName: club.name,
      school: club.school ?? '',
    })
    setSending('')
    if (result === 'need_name') return navigate(P.onboarding('club'))
    navigate(P.clubJoinSent)
  }

  return (
    <div className="cf">
      <label className="cf__box">
        {/* 아이콘 묶음에 돋보기가 없어 여기서 그립니다 */}
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden className="cf__glass">
          <circle cx="11" cy="11" r="7" stroke="currentColor" strokeWidth="2" />
          <path d="M20 20l-3.5-3.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
        <input
          className="cf__input"
          value={q}
          onChange={(e) => setQ(e.target.value.slice(0, 40))}
          placeholder="동아리 이름이나 참여 코드"
          enterKeyHint="search"
        />
        {q && (
          <button type="button" className="cf__clear" onClick={() => setQ('')} aria-label="지우기">
            ×
          </button>
        )}
      </label>

      {typed && (
        <div className="lui-card cf__list">
          {found.map((c) => {
            const mine = myRoles.get(c.id)
            return (
              <div key={c.id} className="cf-row">
                <button type="button" className="cf-row__main" onClick={() => navigate(P.club(c.id))}>
                  <span className="cf-row__avatar">
                    <Face initial={c.name.slice(0, 1)} src={c.logo ?? ''} />
                  </span>
                  <span className="cf-row__who">
                    <span className="cf-row__name">{c.name}</span>
                    <span className="cf-row__sub">{clubPlace(c)}</span>
                  </span>
                </button>
                {mine ? (
                  // 「들어 있음」 이라고만 적었습니다 — 운영진인지 부원인지 이 줄에서 보이게
                  <span className="lui-pill lui-pill--ink cf-row__in">{mine === 'manager' ? '운영진' : '부원'}</span>
                ) : (
                  <button
                    type="button"
                    className="cf-row__join"
                    disabled={Boolean(sending)}
                    onClick={() => join(c)}
                  >
                    {sending === c.id ? '보내는 중…' : '가입 신청'}
                  </button>
                )}
              </div>
            )
          })}

          {found.length === 0 && (
            <p className="cf__none">{loading ? '찾는 중…' : `「${typed}」 이름의 동아리가 아직 없습니다.`}</p>
          )}

          {/* 코드는 이름 목록에서 안 잡힙니다 — 코드를 확인하는 화면으로 넘깁니다 */}
          {codeLike && (
            <button
              type="button"
              className="cf-act"
              onClick={() => navigate(P.clubPick(undefined, typed.toUpperCase()))}
            >
              <span className="cf-act__plus">→</span>
              <span>참여 코드 {typed.toUpperCase()}로 참여하기</span>
            </button>
          )}
          <button
            type="button"
            className="cf-act"
            onClick={() => navigate(P.clubPick(undefined, typed))}
          >
            <span className="cf-act__plus">+</span>
            <span>「{typed}」 새 동아리로 만들기</span>
          </button>
        </div>
      )}

      <JoinAskSheet clubName={ask?.name ?? ''} onClose={() => setAsk(null)} onSend={() => void send()} />
    </div>
  )
}
