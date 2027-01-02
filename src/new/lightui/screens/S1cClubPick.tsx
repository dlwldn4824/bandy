import { useEffect, useMemo, useRef, useState } from 'react'
import { Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import Phone from '../components/Phone'
import TopBar from '../components/TopBar'
import Button from '../components/Button'
import Icon from '../components/Icon'
import { P } from '../paths'
import { useMembership } from '../auth/membership.ts'
import { useGoBack } from '../useGoBack.ts'
import { CLUB_KINDS } from '../clubs/kinds.ts'
import { topicParticle } from '../korean.ts'
import { findClubs, clubPlace, matchesCode, onboardingOptions, type KnownClub } from '../../mocks/auth'
import { rememberClubJoin, claimClub, type ClaimResult } from '../auth/clubJoin'
import { useClubDirectoryLoad } from '../clubs/directory.ts'
import { getSession } from '../auth/kakao.ts'
import { callJoins, hasAuthToken, JoinApiError } from '../auth/bandyApi.ts'
import { forgetPick, rememberPick } from '../auth/pendingPick.ts'
import Face from '../components/Face.tsx'
import JoinAskSheet from '../clubs/JoinAskSheet.tsx'
import { canShareHere, copyText, shareHere } from '../share/share.ts'
import './S1cClubPick.css'


/**
 * 우리 동아리 찾기 — 가입에서 동아리를 고른 사람이 보는 화면.
 *
 * 입구에서 「운영진이세요, 부원이세요」 를 묻지 않습니다. 사람들은 자기를
 * 그렇게 생각하지 않고 「우리 동아리」 로 생각합니다. 학교와 이름을 받고
 * 나서 갈라집니다 —
 *
 *   이미 있는 동아리  → 부원으로 들어가기 (운영진이 받아 주면 끝)
 *   없는 동아리      → 새로 만들기 (만든 사람이 첫 운영진 신청자)
 *
 * 학교로 먼저 좁히는 이유는 같은 이름이 학교마다 있어서입니다. 「소리」 라는
 * 동아리는 어느 학교에나 하나씩 있습니다.
 */
/** 초대 링크로 받은 코드를 가입을 거치는 동안 들고 있는 자리 */
const CODE_KEY = 'bandy.lightui.inviteCode'

/**
 * 로그인 안 된 사람은 먼저 로그인합니다.
 *
 * 초대 링크가 이 화면으로 옵니다. 로그인 없이 열어 주면 코드를 찾아 줄 수도,
 * 신청을 서버에 보낼 수도 없어서 「기다리는 중」 만 보이고 운영진에게는 아무것도
 * 안 갔습니다. 주소에 실린 것(코드 · 이름 · 학교)을 적어 두고 로그인으로 보냅니다.
 * 로그인을 마치면 그 주소 그대로 여기로 돌아옵니다 (`afterSignIn`).
 */
const S1cClubPick = () => {
  const { search } = useLocation()
  if (!getSession()) {
    if (search) rememberPick(search)
    return <Navigate to={P.start()} replace />
  }
  return <ClubPick />
}

const ClubPick = () => {
  const navigate = useNavigate()
  const goBack = useGoBack()
  const [params] = useSearchParams()
  /*
    소속은 미리 채우지 않습니다. 전에는 내 프로필의 학교가 말없이 들어가서,
    찾기는 그 학교로 좁혀지고 만드는 동아리에도 그 학교가 붙었습니다.
    등록 전 동아리 페이지에서 「우리 동아리예요」 로 온 때만 그 동아리 주소에
    적힌 학교를 소속 칸에 넣어 둡니다 — 그건 그 동아리의 값입니다.
  */
  const linkedSchool = params.get('school') ?? ''

  /**
   * 등록 전 동아리 페이지에서 「우리 동아리예요」 를 누르고 오면 이름이 실려
   * 옵니다. 거기서는 이름을 이미 알고 있는데, 받아 적게 하면 한 글자 차이로
   * 다른 동아리가 생깁니다.
   */
  /*
    초대 링크로 오면 코드가 실려 옵니다 — 받아 적다 틀릴 일이 없게 미리 적어 둡니다.

    로그인 전에 링크를 누른 사람은 가입을 거쳐 돌아옵니다. 그 사이에 주소의
    코드가 떨어져 나가므로 이 창이 열려 있는 동안만 따로 들고 있습니다.
  */
  const [query, setQuery] = useState(() => {
    const fromLink = params.get('code')?.trim() ?? ''
    try {
      if (fromLink) sessionStorage.setItem(CODE_KEY, fromLink)
      return fromLink || params.get('name')?.trim() || sessionStorage.getItem(CODE_KEY) || ''
    } catch {
      return fromLink || params.get('name')?.trim() || ''
    }
  })
  const nameInput = useRef<HTMLInputElement>(null)
  // 적어 둔 아홉 곳 + 서버에 올라간 동아리 (승인된 동아리가 여기로 들어옵니다)
  const { clubs: directory, loading } = useClubDirectoryLoad(undefined)
  const byName = useMemo(() => findClubs('', query, directory), [query, directory])
  const typed = query.trim()

  /**
   * 코드로 찾기 — 서버에 묻습니다.
   *
   * 동아리 목록에는 코드가 없습니다(누구에게나 나가는 목록입니다). 그래서
   * 초대 글대로 코드를 넣어도 아무 동아리도 안 나왔습니다. 코드처럼 생긴
   * 것을 적었고 이름으로는 안 나올 때만 묻습니다.
   */
  const codeLike = /^[A-Za-z0-9-]{5,16}$/.test(typed)
  const [byCode, setByCode] = useState<
    | { for: string; state: 'found'; club: KnownClub; role: 'manager' | 'member' }
    | { for: string; state: 'none' | 'expired' | 'limited' }
    | null
  >(null)
  useEffect(() => {
    if (!codeLike || byName.length > 0 || !hasAuthToken()) return
    let alive = true
    // 적는 동안에는 묻지 않습니다 — 글자마다 물으면 횟수 제한에 먼저 걸립니다
    const timer = window.setTimeout(async () => {
      try {
        const data = await callJoins<{
          role: 'manager' | 'member'
          club: { id: string; name: string; university: string; logoUrl?: string }
        }>('find-code', { code: typed })
        if (!alive) return
        setByCode({
          for: typed,
          state: 'found',
          role: data.role === 'manager' ? 'manager' : 'member',
          club: {
            id: data.club.id,
            name: data.club.name,
            school: data.club.university || null,
            code: '',
            ...(data.club.logoUrl ? { logo: data.club.logoUrl } : {}),
          },
        })
      } catch (e) {
        if (!alive) return
        const why = e instanceof JoinApiError ? e.code : ''
        setByCode({
          for: typed,
          state: why === 'code_expired' ? 'expired' : why === 'too_many_requests' ? 'limited' : 'none',
        })
      }
    }, 500)
    return () => {
      alive = false
      window.clearTimeout(timer)
    }
  }, [typed, codeLike, byName.length])

  /** 지금 적힌 것에 대한 답만 씁니다 — 지우고 다시 적으면 옛 답이 남아 있습니다 */
  const coded = byCode && byCode.for === typed && codeLike && byName.length === 0 ? byCode : null
  const matches = coded?.state === 'found' ? [coded.club] : byName
  const asManager = coded?.state === 'found' && coded.role === 'manager'
  // 이미 들어가 있는 동아리에 또 신청하게 두지 않습니다 (운영진 코드로 온 부원은 예외)
  const { memberships } = useMembership()
  const alreadyIn = (clubId: string) => {
    const role = memberships.find((m) => m.clubId === clubId)?.role
    return Boolean(role) && (!asManager || role === 'manager')
  }

  /** 초대 코드로 동아리를 찾은 상태 — 누르기만 하면 됩니다 */
  const invited = coded?.state === 'found'
  /** 코드처럼 생긴 것을 적었고 서버의 답을 아직 못 받았습니다 */
  const asking = codeLike && byName.length === 0 && hasAuthToken() && coded === null

  // 적은 이름과 똑같은 동아리가 이미 있으면 「새로 만들기」 를 권하지 않습니다
  const exact = matches.some((c) => c.name.replace(/\s+/g, '') === typed.replace(/\s+/g, ''))

  /**
   * 이름 없이 신청하면 **받는 쪽이 누군지 알 수 없습니다.**
   *
   * 온보딩의 「다음」 은 닉네임이 없으면 눌리지 않지만, 이 화면은 주소로
   * 바로 들어올 수 있습니다. 그렇게 보낸 신청은 운영진 신청함에 「이름
   * 없음」 으로 떠서, 받을지 말지를 판단할 단서가 학교밖에 없습니다.
   * 지어내서 채울 수는 없으니 이름을 먼저 받습니다 — 적던 것은 남아 있어
   * 돌아오면 그대로 이어집니다.
   */
  // 실명도 같습니다 — 운영진은 신청함에서 실명을 보고 받습니다. 서버도 실명 없는 신청은 안 받습니다
  const needsName = !getSession()?.nickname?.trim() || !getSession()?.realName?.trim()

  /** 부원 코드로 찾았습니다 — 누르면 신청이 가고, 운영진이 실명을 보고 받습니다 */
  const asInvitedMember = coded?.state === 'found' && coded.role === 'member'
  const [joining, setJoining] = useState(false)
  const [ask, setAsk] = useState<KnownClub | null>(null)

  const joinExisting = async (club: KnownClub) => {
    if (needsName) return navigate(P.onboarding('club'))
    if (joining) return
    const withCode = coded?.state === 'found' && coded.club.id === club.id
    const sending = rememberClubJoin({
      kind: 'join',
      clubId: club.id,
      clubName: club.name,
      school: club.school ?? clubPlace(club),
      // 코드로 찾아 들어왔으면 같이 보냅니다 — 운영진 코드는 서버가 여기서 한 번 쓰고 버립니다
      ...(withCode ? { inviteCode: typed } : {}),
    })
    /*
      로그인했으면 서버의 답을 기다립니다. 먼저 넘어가면 「기다리는 중」 이
      비쳤다가, 이미 부원이었다는 답이 오면 화면이 바뀌어 버립니다.
    */
    if (hasAuthToken()) {
      setJoining(true)
      const result = await sending
      setJoining(false)
      if (result === 'need_name') return navigate(P.onboarding('club'))
    }
    try {
      sessionStorage.removeItem(CODE_KEY)
    } catch {
      /* 못 지워도 창을 닫으면 사라집니다 */
    }
    forgetPick()
    navigate(P.clubJoinSent)
  }

  /**
   * 새로 만들기 — 기다리는 화면 없이 그 자리에서 끝납니다.
   *
   * 전에는 신청을 보내고 밴디가 확인해 주기를 기다렸습니다. 확인 수단이
   * 「공식 인스타 계정에서 코드를 밴디로 보내기」 라 아무도 못 끝냈습니다.
   */
  const [busy, setBusy] = useState(false)
  const [taken, setTaken] = useState<ClaimResult['taken']>(undefined)
  const [failed, setFailed] = useState(false)
  /*
    만들기 전에 갈래와 대략의 부원 수를 묻습니다. 전에는 이름만 받아서
    다른 동아리가 찾을 때 무슨 동아리인지, 얼마나 큰지 알 수 없었습니다.
  */
  const [making, setMaking] = useState(false)
  const [category, setCategory] = useState('')
  const [headcount, setHeadcount] = useState('')
  const count = Number(headcount)
  /*
    어느 학교 동아리인지 — 전에는 만드는 사람의 학교가 말없이 붙었습니다.
    광운대 학생이 연합 동아리나 다른 학교 동아리를 만들어도 「광운대학교」 가
    붙었고 고칠 자리가 없었습니다. 미리 골라 두지 않고, 만드는 사람이 고릅니다.
  */
  const [affil, setAffil] = useState(linkedSchool)
  const clubSchool = affil.trim()
  const formReady =
    Boolean(category) &&
    Number.isInteger(count) &&
    count >= 1 &&
    count <= 2000 &&
    clubSchool.length > 1

  /** 운영진에게 등록을 부탁하는 링크 — 이름 · 학교가 적힌 채로 「새로 만들기」 가 열립니다 */
  const [asked, setAsked] = useState('')
  const askManager = async () => {
    const link = `${window.location.origin}${P.clubPick(undefined, typed)}`
    const text = `밴디에 우리 동아리 「${typed}」 를 등록해 주세요. 링크를 열면 이름이 입력되어 있어 바로 만들 수 있습니다. 등록하고 초대 링크를 보내 주세요.`
    if (canShareHere()) {
      const r = await shareHere('밴디 동아리 등록', text, link)
      if (r === 'done') return setAsked('')
    }
    const ok = await copyText(`${text}\n${link}`)
    setAsked(ok ? '보낼 글을 복사했습니다. 카카오톡 운영진 방에 붙여 넣어 보내세요.' : `복사가 막혀 있습니다. 이 주소를 운영진에게 보내 주세요: ${link}`)
  }

  const createNew = async () => {
    if (!typed || busy) return
    if (needsName) return navigate(P.onboarding('club'))
    if (!making) return setMaking(true)
    if (!formReady) return
    setTaken(undefined)
    setFailed(false)
    setBusy(true)
    const r = await claimClub({ clubName: typed, school: clubSchool, category, memberCount: count })
    setBusy(false)
    if (r.ok) return goBack(P.console)
    if (r.taken) return setTaken(r.taken)
    setFailed(true)
  }

  return (
    <Phone>
      <TopBar title="우리 동아리 찾기" fallback={P.home} />
      <div className="lui-body">
        <div className="s1c">
          <p className="s1c__lead">
            {invited ? (
              asInvitedMember ? (
                '초대받은 동아리를 찾았습니다. 아래 동아리를 누르시면 바로 부원이 됩니다.'
              ) : (
                '초대받은 동아리를 찾았습니다. 아래 동아리를 누르시면 참여 신청이 전달됩니다.'
              )
            ) : (
              '동아리 이름이나 받은 참여 코드를 입력해 주세요.'
            )}
          </p>

          <input
            ref={nameInput}
            className="lui-input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="동아리 이름 또는 참여 코드"
            maxLength={30}
            autoFocus
          />


          <div className="s1c__gap" />

          {matches.length > 0 && (
            <>
              {/* 학교를 안 묻는 사람(직장인·그 외)에게는 목록이 전국입니다 —
                  「이 학교의」 라고 하면 어느 학교를 말하는지 알 수 없습니다 */}
              <p className="s1c__label">
                {/* 코드로 맞춘 것이면 그렇다고 말해 줍니다 — 운영진에게 받은
                    코드가 맞는지 적은 사람이 확인할 수 있어야 합니다 */}
                {typed
                  ? asManager
                    ? '운영진 코드로 찾았습니다'
                    : coded?.state === 'found' || matches.some((c) => matchesCode(c, typed))
                      ? '코드로 찾았습니다'
                      : '찾은 동아리'
                  : '등록된 동아리'}
              </p>
              <div className="lui-card s1c__list">
                {matches.map((club) => (
                  <button
                    key={club.id}
                    type="button"
                    className="s1c-row"
                    disabled={joining}
                    // 코드로 온 사람에게는 위 안내가 누르면 무슨 일이 생기는지 이미 말해 줍니다
                    onClick={() =>
                      alreadyIn(club.id)
                        ? navigate(P.club(club.id))
                        : invited || needsName
                          ? void joinExisting(club)
                          : setAsk(club)
                    }
                  >
                    <span className="s1c-row__avatar">
                      <Face initial={club.name.slice(0, 1)} src={club.logo} />
                    </span>
                    <span className="s1c-row__main">
                      <span className="s1c-row__name">{club.name}</span>
                      <span className="s1c-row__sub">
                        {/* 목록의 인원은 만들 때 적은 대략의 수라 「부원」 으로 보이면
                            안 됩니다. 실제 부원 수는 동아리 페이지에 있습니다 */}
                        {[
                          clubPlace(club) + (club.verified ? ' · 학교 인증' : ''),
                          club.since ? `${club.since}년 창단` : null,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    </span>
                    <span className="s1c-row__go">
                      {alreadyIn(club.id)
                        ? '가입한 동아리'
                        : asManager
                        ? '운영진으로 신청'
                        : asInvitedMember
                          ? joining
                            ? '가입 중…'
                            : '부원으로 가입하기'
                          : joining
                            ? '보내는 중…'
                            : '부원으로 신청'}
                    </span>
                    <Icon name="chevron-right" size={16} className="s1c-row__chev" />
                  </button>
                ))}
              </div>
            </>
          )}

          {/* 만드는 길은 이름을 적어야 나타납니다. 그래서 목록에 뭔가 하나라도
              있으면, 거기 없는 동아리를 만들 수 있다는 말이 화면 어디에도
              없었습니다. 목록이 비었든 아니든 적으면 만들 수 있다고 합니다. */}
          {!typed &&
            !loading &&
            (
              <p className="s1c__empty">
                {matches.length === 0
                  ? '등록된 동아리가 아직 없습니다. 위에 동아리 이름을 입력하면 새로 만들 수 있습니다.'
                  : '찾는 동아리가 없으면 위에 이름을 입력해 새로 만들 수 있습니다.'}
              </p>
            )}

          {/* 코드처럼 생긴 것을 적었는데 아무것도 안 나오면, 그건 새 동아리를
              만들려는 게 아니라 코드를 잘못 적은 것입니다. 「ZZZZ99 새로
              만들기」 를 먼저 보여 주면 오타가 동아리 이름이 됩니다. */}
          {typed && matches.length === 0 && codeLike && coded && (
            <p className="s1c__empty">
              {coded.state === 'expired'
                ? '날짜가 지난 운영진 코드입니다. 운영진에게 새 코드를 받아 주세요.'
                : coded.state === 'limited'
                  ? '코드를 너무 여러 번 입력했습니다. 잠깐 뒤에 다시 입력해 주세요.'
                  : '그 코드를 가진 동아리가 없습니다. 이미 쓴 운영진 코드일 수도 있습니다. 운영진에게 다시 확인해 주세요.'}
            </p>
          )}
          {asManager && (
            <p className="s1c__empty">
              신청하면 이 코드는 더 쓸 수 없습니다. 운영진이 승인하면 운영진이 됩니다.
            </p>
          )}

          {asking && <p className="s1c__empty">코드로 동아리를 찾고 있습니다…</p>}

          {/* 코드로 동아리를 찾았으면 그 코드를 이름 삼아 새로 만들라고 권하지 않습니다.
              코드를 찾는 중에도 안 보여 줍니다 — 「M3L0D1 새로 만들기」 를 누르면
              초대 코드가 동아리 이름이 됩니다. */}
          {typed && !exact && coded?.state !== 'found' && !asking && (
            <>
              <div className="s1c__gap" />
              <p className="s1c__label">찾는 동아리가 없나요</p>
              {/* 갈래는 둘입니다 — 내가 만들어 운영진이 되거나, 운영진이 만들 때까지 기다리거나 */}
              {!making ? (
                <button type="button" className="lui-card s1c-new" onClick={createNew} disabled={busy}>
                  <span className="s1c-new__title">
                    <b>{typed}</b> 새로 만들기
                  </span>
                  <span className="s1c-new__sub">
                    만드신 분이 운영진이 됩니다
                  </span>
                </button>
              ) : (
                <div className="lui-card s1c-make">
                  <p className="s1c-new__title">
                    <b>{typed}</b> 만들기
                  </p>
                  <p className="s1c-make__label">어떤 동아리인가요</p>
                  <div className="s1c-make__chips">
                    {CLUB_KINDS.map((k) => (
                      <button
                        key={k.id}
                        type="button"
                        className={`s1c-chip${category === k.id ? ' s1c-chip--on' : ''}`}
                        aria-pressed={category === k.id}
                        onClick={() => setCategory(k.id)}
                      >
                        {k.label}
                      </button>
                    ))}
                  </div>
                  <p className="s1c-make__label">소속</p>
                  <label className="s1c-make__count">
                    <input
                      list="s1c-schools"
                      value={affil}
                      onChange={(e) => setAffil(e.target.value.slice(0, 40))}
                      placeholder="학교 이름, 또는 「서울 연합」 「직장인 밴드」"
                    />
                    <datalist id="s1c-schools">
                      {onboardingOptions.schools.map((n) => (
                        <option key={n} value={n} />
                      ))}
                    </datalist>
                  </label>
                  <p className="s1c-make__label">규모 — 대략 몇 명인가요</p>
                  <label className="s1c-make__count">
                    <input
                      inputMode="numeric"
                      value={headcount}
                      onChange={(e) => setHeadcount(e.target.value.replace(/\D/g, '').slice(0, 4))}
                      placeholder="예: 25"
                    />
                    <span>명</span>
                  </label>
                  <Button block onClick={createNew} disabled={busy || !formReady}>
                    {busy ? '만드는 중…' : '동아리 만들기'}
                  </Button>
                  <p className="s1c-new__sub">만드신 분이 운영진이 됩니다.</p>
                </div>
              )}
              <div className="lui-card s1c-wait">
                <p className="s1c-wait__title">운영진이 아니시면 기다려 주세요</p>
                <p className="s1c-wait__body">
                  「운영진에게 보내기」 를 누르면 <b>{typed}</b> 이름이 입력된 등록 링크를 보낼 수
                  있습니다. 운영진이 등록한 뒤 초대 링크를 보내 주면, 그 링크로 참여 신청을
                  보내실 수 있습니다.
                </p>
                <div className="s1c-wait__acts">
                  <Button
                    block
                    variant="ghost"
                    onClick={() => {
                      forgetPick()
                      navigate(P.home)
                    }}
                  >
                    동아리 없이 둘러보기
                  </Button>
                  {/*
                    운영진에게 「등록해 달라」 고 말로만 전하면, 운영진은 어디서
                    무엇을 눌러야 하는지 다시 찾아야 했습니다. 이름과 학교가 적힌
                    채로 열리는 등록 링크를 그대로 보냅니다.
                  */}
                  <Button block onClick={() => void askManager()}>
                    운영진에게 보내기
                  </Button>
                </div>
                {asked && <p className="s1c-wait__done">{asked}</p>}
              </div>
            </>
          )}

          {/* 이름이 이미 잡혀 있으면 가로채지 않습니다. 거기 부원으로
              들어가는 게 맞는 길이라 그 버튼을 바로 둡니다. */}
          {taken && (
            <p className="s1c__empty">
              {taken.sameSchool ? (
                <>
                  {taken.university}에 이미 <b>{taken.name}</b>
                  {topicParticle(taken.name)} 있습니다. 우리 동아리가 맞다면{' '}
                </>
              ) : (
                <>
                  <b>{taken.name}</b>
                  {topicParticle(taken.name)} 이미 있습니다
                  {taken.university ? ` · ${taken.university}` : ''}.{' '}
                </>
              )}
              <button
                type="button"
                className="s1c__link"
                onClick={() =>
                  joinExisting({
                    id: taken.id,
                    name: taken.name,
                    school: taken.university || null,
                    code: '',
                  })
                }
              >
                부원으로 신청하기
              </button>
            </p>
          )}

          {failed && <p className="s1c__empty">지금은 만들지 못했습니다. 잠시 뒤에 다시 해 주세요.</p>}

          <div className="s1c__gap" />
          <p className="s1c__note">
            가입한 동아리가 없으시면 아래 「동아리 없이 둘러보기」 를 누르세요. 나중에 동아리
            탭에서 찾아 참여하실 수 있습니다.
          </p>
        </div>
      </div>

      <div className="lui-bottombar">
        <Button
          variant="ghost"
          block
          onClick={() => {
            forgetPick()
            navigate(P.home)
          }}
        >
          동아리 없이 둘러보기
        </Button>
      </div>
      <JoinAskSheet
        clubName={ask?.name ?? ''}
        onClose={() => setAsk(null)}
        onSend={() => {
          setAsk(null)
          if (ask) void joinExisting(ask)
        }}
      />
    </Phone>
  )
}

export default S1cClubPick
