import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { profileMissing, track } from '../analytics.ts'
import { BIRTH_HINT, birthDateProblem } from '../birthDate.ts'
import Phone from '../components/Phone.tsx'
import TopBar from '../components/TopBar.tsx'
import Button from '../components/Button.tsx'
import PickerField from '../components/PickerField.tsx'
import { looksLikeRealName, looksLikeRealPhone, looksLikeNickname, looksLikeSchoolName, nicknameProblem } from '../tickets/reservations.ts'
import { P } from '../paths.ts'
import { useGoBack } from '../useGoBack.ts'
import { hasAuthToken } from '../auth/bandyApi.ts'
import { getSession, saveProfile, pushProfile, KAKAO_DEFAULT_NAME } from '../auth/kakao.ts'
import { onboardingOptions, departmentOptions } from '../../mocks/auth.ts'
import { forgetSide, parseSide } from '../auth/side.ts'
import { takeReturn } from '../auth/returnTo.ts'
import { takePick } from '../auth/pendingPick.ts'
import './S1bOnboarding.css'
import { formatPhone } from '../phone.ts'

/**
 * 온보딩 1스텝 — 최초 로그인 뒤 학교·학과·닉네임을 받습니다.
 *
 * Figma 에 이 프레임은 없습니다. 기존 입력·칩 스타일만 써서 한 화면으로 만들었고,
 * 디자인이 나오면 그대로 맞추면 됩니다.
 */
/**
 * 입장마다 받을 것도, 끝나고 갈 곳도 다릅니다.
 *
 * 동아리는 여기서 동아리를 정하지 않습니다 — 닉네임·학교까지만 받고 다음 화면(S24)에서
 * 만들지 코드로 들어갈지 고릅니다. 그래야 「운영진이세요 부원이세요」 를 묻지 않아도 됩니다.
 * 공연장은 학교·학과가 아예 해당이 없어서 공연장 이름과 주소를 대신 받습니다.
 *
 * 한 화면이 세 모습을 하는 게 화면을 셋으로 나누는 것보다 낫습니다 —
 * 공통인 닉네임·동의 부분이 셋으로 복사되지 않습니다.
 */
/**
 * 어떤 분인지.
 *
 * 처음에는 모두 대학생이라고 보고 학교·학과를 필수로 받았습니다. 그런데
 * 졸업생도 동아리에 남아 있고, 공연장 쪽은 아예 학생이 아니고, 관객 중에는
 * 직장인이 많습니다. 학교 칸을 비울 수 없어서 아무 학교나 적고 넘어가면
 * 그 데이터는 쓸모가 없어집니다.
 *
 * 그래서 먼저 묻고, 답에 따라 학교를 묻거나 묻지 않습니다.
 */
export const WHO = [
  { key: 'student', label: '대학생', needsSchool: true },
  { key: 'alumni', label: '졸업생', needsSchool: true },
  { key: 'other', label: '그 외', needsSchool: false },
] as const

export type WhoKey = (typeof WHO)[number]['key']

/**
 * 적던 것을 잠깐 적어 둡니다.
 *
 * 약관이나 개인정보 처리방침을 보려면 이 화면을 떠나야 하는데, 돌아오면
 * 컴포넌트가 새로 그려져서 닉네임부터 다시 적어야 했습니다. 읽어 보라고
 * 링크를 걸어 놓고 읽으면 벌을 주는 꼴이라, 떠날 때 적어 두고 돌아오면
 * 되살립니다.
 *
 * sessionStorage 라 탭을 닫으면 사라집니다 — 남의 기기에 남길 값이 아닙니다.
 */
const DRAFT_KEY = 'bandy.lightui.onboardingDraft'

interface Draft {
  nickname: string
  realName?: string
  who: string | null
  school: string
  department: string
  email?: string
  phone?: string
  birthDate?: string
  agreed: boolean
}

function readDraft(): Partial<Draft> {
  try {
    return JSON.parse(sessionStorage.getItem(DRAFT_KEY) || '{}') as Partial<Draft>
  } catch {
    return {}
  }
}

function writeDraft(d: Draft) {
  try {
    sessionStorage.setItem(DRAFT_KEY, JSON.stringify(d))
  } catch {
    /* 저장이 막히면 예전처럼 사라집니다 — 흐름 자체는 막지 않습니다 */
  }
}

function clearDraft() {
  try {
    sessionStorage.removeItem(DRAFT_KEY)
  } catch {
    /* 무시 */
  }
}

/**
 * 가입하는 사람에게 묻는 것은 하나입니다. 전에는 「동아리 / 관객」 으로 갈라
 * 따로 두었는데, 묻는 것은 같았고 끝난 뒤 가는 곳만 달랐습니다.
 */
const form = {
  /** 학교·학과를 받을지 */
  school: true,
}

/** 칸 아래 한 줄 — 틀렸으면 그 이유를 빨갛게, 아니면 안내 */
const Hint = ({ bad, children }: { bad?: string | false; children?: string }) =>
  bad || children ? <p className={`ob__hint${bad ? ' ob__hint--bad' : ''}`}>{bad || children}</p> : null

const FIELD_NAME: Record<string, string> = {
  nickname: '닉네임',
  realName: '실명',
  birthDate: '생년월일',
  who: '현재 신분',
  school: '학교 · 학과',
  phone: '연락처',
  email: '이메일',
  agreed: '약관 동의',
}

const looksLikeEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim())

const S1bOnboarding = () => {
  const navigate = useNavigate()
  const goBack = useGoBack()
  const [params] = useSearchParams()
  const session = getSession()
  const asked = parseSide(params.get('as'))

  /**
   * 고치러 온 것인가, 가입하는 중인가.
   *
   * 이 화면 하나로 둘을 다 했습니다. 그래서 마이에서 「내 정보」 를
   * 누르면 「처음이시네요」 가 뜨고, 뒤로가기는 가입 첫 화면으로 갔고,
   * 저장하면 둘러보기로 튕겼습니다. 이미 가입한 사람이 가입을 다시
   * 하는 꼴이었습니다.
   *
   * 가입을 마친 사람이 `as` 없이 들어오면 고치러 온 것입니다. 동아리를
   * 새로 등록하러 오는 사람은 S0 을 거쳐 `as` 를 들고 옵니다.
   */
  const editing = !asked && session?.onboarded === true
  // 고치러 온 게 아니라, 빠진 칸이 있어 useProfileGate 가 보낸 기존 가입자
  const [gated] = useState(() => editing && !!session && profileMissing(session))
  // 그때는 빈 칸만 묻습니다 — 이미 적은 정보를 처음부터 다시 적게 하지 않습니다
  const [ask] = useState(() => ({
    nickname: !gated || !looksLikeNickname(session?.nickname),
    realName: !gated || !looksLikeRealName(session?.realName ?? ''),
    birthDate: !gated || !!birthDateProblem(session?.birthDate ?? ''),
    who: !gated || !session?.who,
    phone: !gated || !looksLikeRealPhone(session?.phone ?? ''),
    email: !gated || !looksLikeEmail(session?.email ?? ''),
    agreed: !gated,
  }))

  // 깔때기가 끝났는데 적어 둔 쪽이 남아 있으면, 다음에 또 끌려 들어갑니다
  useEffect(() => {
    if (editing) forgetSide()
  }, [editing])

  // 약관을 보러 나갔다 돌아왔을 때 적던 것을 되살립니다
  const draft = readDraft()
  // 카카오 기본 닉네임(「밴디 사용자」)은 채워 두지 않습니다 — 그대로 넘기면 그게 이름이 됐습니다
  // 적던 것이 비어 있으면 계정에 있는 값을 씁니다. 안 묻는 칸은 늘 계정 값입니다
  const start = (asked: boolean, typed?: string | null, saved?: string) => (asked && typed) || saved || ''
  const [nickname, setNickname] = useState(
    start(ask.nickname, draft.nickname, session?.nickname === KAKAO_DEFAULT_NAME ? '' : session?.nickname),
  )
  const [realName, setRealName] = useState(start(ask.realName, draft.realName, session?.realName))
  const [who, setWho] = useState(start(ask.who, draft.who, session?.who))
  const needsSchool = form.school && (WHO.find((w) => w.key === who)?.needsSchool ?? false)
  const [school, setSchool] = useState(start(ask.who, draft.school, session?.school))
  const [department, setDepartment] = useState(start(ask.who, draft.department, session?.department))

  // 「불쾌한 내용을 올리지 않겠다」 에 대한 동의는 이용자 글이 있는 앱이면
  // 받아야 합니다 (Apple 1.2). 약관 안에 묻어 두지 않고 따로 체크를 받습니다.
  const [email, setEmail] = useState(start(ask.email, draft.email, session?.email))
  const [phone, setPhone] = useState(formatPhone(start(ask.phone, draft.phone, session?.phone)))
  const [agreed, setAgreed] = useState(draft.agreed || !ask.agreed)
  const [birthDate, setBirthDate] = useState(start(ask.birthDate, draft.birthDate, session?.birthDate))
  const birthProblem = birthDateProblem(birthDate)
  const birthBad = birthDate !== '' && !!birthProblem
  // 「다음」 을 눌렀는데 빠진 칸이 있으면 빨갛게 — 무엇이 빠졌는지 보이게
  const [tried, setTried] = useState(false)
  const [sending, setSending] = useState(false)
  // 저장하지 못했을 때 — 'login' 은 로그인이 만료된 것
  const [failed, setFailed] = useState<'' | 'retry' | 'login'>('')

  /*
    연락처는 **반드시 받습니다.**

    전에는 「안 적어도 괜찮아요」 였습니다. 그런데 공연이 미뤄지거나
    취소될 때 알릴 길이 번호밖에 없고, 예매 확인도 번호로 합니다.
    비워 둔 사람에게는 아무것도 못 알립니다.
  */
  const phoneDigits = phone.replace(/\D/g, '')

  /*
    가입에서 필요한 정보를 **전부** 받습니다(2026-12-17). 「더 적기 (선택)」 로
    숨겨 두니 닉네임만 적고 넘어가, 예매 화면에서 이름 칸이 비어 막혔습니다.
    quick 은 이제 다 적은 뒤 어디로 보낼지(홈 / 동아리 찾기)만 가릅니다.
  */
  const quick = !editing && asked !== 'club'
  const phoneOk = looksLikeRealPhone(phoneDigits)
  const phoneBad = phoneDigits.length > 0 && !phoneOk
  const emailOk = looksLikeEmail(email)
  const emailBad = email.trim() !== '' && !emailOk
  // 한글은 자음부터 찍히므로, 적는 중이 아니라 칸을 벗어난 뒤에 짚습니다
  const [nickLeft, setNickLeft] = useState(false)
  const nickBad = (tried || (nickLeft && nickname.trim() !== '')) && nicknameProblem(nickname)
  // 적은 실명은 실명처럼 보여야 합니다 — 예매자 이름으로 그대로 쓰입니다
  const nameBad = realName.trim() !== '' && !looksLikeRealName(realName)
  const ready =
    looksLikeNickname(nickname) &&
    looksLikeRealName(realName) &&
    who &&
    (!needsSchool || !ask.who || (looksLikeSchoolName(school) && looksLikeSchoolName(department))) &&
    phoneOk &&
    emailOk &&
    !birthProblem &&
    agreed
  const missing = [
    !looksLikeNickname(nickname) && 'nickname',
    !looksLikeRealName(realName) && 'realName',
    !!birthProblem && 'birthDate',
    !who && 'who',
    needsSchool && ask.who && !(looksLikeSchoolName(school) && looksLikeSchoolName(department)) && 'school',
    !phoneOk && 'phone',
    !emailOk && 'email',
    !agreed && 'agreed',
  ].filter(Boolean) as string[]
  useEffect(() => {
    if (!editing) track('signup_view')
  }, [editing])

  // 적을 때마다 적어 둡니다. 약관을 보러 나갔다 와도 그대로 남습니다.
  useEffect(() => {
    writeDraft({ nickname, realName, who, school, department, email, phone, birthDate, agreed })
  }, [nickname, realName, who, school, department, email, phone, birthDate, agreed])

  const submit = async () => {
    if (sending) return
    if (!session || failed === 'login') return navigate(session ? P.start() : P.home)
    if (!ready) {
      setTried(true)
      track('signup_blocked', { missing })
      return
    }

    /*
      서버에 저장된 것을 보고 넘어갑니다. 전에는 기다리지 않고 넘어가서, 홈이
      저장 전의 옛 정보를 받아 방금 적은 값을 덮었고, 저장이 안 돼도 아무 말이
      없었습니다 — 같은 화면이 계속 다시 떴습니다(2026-12-17).
    */
    const signedIn = hasAuthToken()
    setFailed('')
    setSending(true)
    const ok = await pushProfile({
      nickname: nickname.trim(),
      realName: realName.trim(),
      who,
      school: needsSchool ? school : '',
      department: needsSchool ? department : '',
      email: email.trim(),
      phone: phone.trim(),
      birthDate,
      // 동의한 때는 서버 시계로 적힙니다 — 기기 시계는 바꿀 수 있습니다
      agreed: ask.agreed && agreed,
      onboarded: true,
    })
    setSending(false)
    // 로그인 쪽지 없이 도는 환경(서버 없음)에서는 기기에만 남기고 넘어갑니다
    if (!ok && signedIn) {
      track('signup_save_failed', { login: hasAuthToken() })
      return setFailed(hasAuthToken() ? 'retry' : 'login')
    }

    if (!editing) track('signup_done')
    saveProfile({
      ...session,
      nickname: nickname.trim(),
      realName: realName.trim(),
      // 학교를 안 묻는 사람(직장인·그 외)은 비워 둡니다. 빈 값이
      // 맞는 답이라 적어 두고, 끝냈다는 것은 onboarded 로 따로 남깁니다.
      school: needsSchool ? school : '',
      department: needsSchool ? department : '',
      initial: nickname.trim()[0],
      // 앱을 열 때 빠진 칸을 다시 묻는 검사(useProfileGate)가 이 기기 값을 봅니다
      phone: phone.replace(/\D/g, ''),
      email: email.trim(),
      birthDate,
      who,
      onboarded: true,
    })
    forgetSide()
    clearDraft()
    // 빠진 칸을 채우러 온 사람은 열려던 화면으로 보냅니다
    if (gated) return goBack(takeReturn() ?? P.home)
    // 고치러 온 사람은 왔던 자리로 돌려보냅니다
    if (editing) return goBack(P.me)
    // 초대 링크로 온 사람은 코드가 적힌 동아리 찾기로 갑니다
    const pick = takePick()
    // 뒤로 눌렀을 때 방금 적은 양식이 다시 나오지 않게 덮어씁니다
    if (pick) return goBack(pick)
    // 공연이나 동아리 페이지를 열려다 가입한 사람은 그 화면으로 돌려보냅니다
    const back = asked === 'club' ? null : takeReturn()
    if (back) return goBack(back)
    // 둘러보러 온 사람은 홈으로 — 동아리는 동아리 탭에서 찾습니다
    if (quick) return goBack(P.home)
    // 동아리로 온 사람은 「우리 동아리 찾기」 로. 내 학교로 좁히지 않습니다 —
    // 연합 · 다른 학교 동아리가 안 보였습니다.
    goBack(P.clubPick())
  }

  return (
    <Phone>
      {/* Figma 는 뒤로가기를 그리지 않았지만, URL 로 바로 들어오면 빠져나갈 길이 없습니다 */}
      <TopBar
        title={gated ? '추가 정보' : editing ? '내 정보' : '회원가입'}
        // 빠진 칸이 있으면 어디로 가든 다시 이 화면이라, 되돌아오기만 하는 버튼은 두지 않습니다
        back={gated ? false : editing ? P.me : P.start()}
        right={<span className="lui-topbar__side" />}
      />
      <div className="lui-body">
        <div className="ob">
          <div className="ob__gap-14" />
          <h1 className="ob__title">{gated ? '추가 정보를 입력해 주세요' : editing ? '내 정보 수정' : '가입 정보를 입력해 주세요'}</h1>
          <div className="ob__gap-14" />
          <p className="ob__lead">
            {gated
              ? '회원가입에 필요한 정보가 갱신되어 추가 정보 입력이 필요합니다. 이미 입력하신 정보와 예매 내역은 그대로 유지됩니다.'
              : '예매와 동아리 활동에 필요한 정보입니다. 모두 입력하셔야 시작할 수 있으며, 나중에 마이에서 수정할 수 있습니다.'}
          </p>

          {ask.nickname && (
            <>
              <div className="ob__gap-26" />
              <span className="ob__label">닉네임</span>
              <input
                className={`lui-input${nickBad ? ' lui-input--bad' : ''}`}
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                onBlur={() => setNickLeft(true)}
                placeholder="닉네임을 입력해주세요"
                maxLength={12}
              />
              <Hint bad={nickBad}>2자 이상 12자 이하로 입력해 주세요.</Hint>
            </>
          )}

          {ask.realName && (
            <>
              {/* 실명은 처음부터 받습니다 — 예매자 이름이 계정 실명이라, 넘기면 예매 화면에서 막힙니다 */}
              <div className="ob__gap-16" />
              <span className="ob__label">실명</span>
              <input
                className={`lui-input${nameBad || (tried && !looksLikeRealName(realName)) ? ' lui-input--bad' : ''}`}
                value={realName}
                onChange={(e) => setRealName(e.target.value)}
                placeholder="실명을 입력해주세요"
                autoComplete="name"
                maxLength={20}
              />
              <Hint
                bad={
                  nameBad
                    ? '실명을 한글이나 영문 2자 이상으로 입력해 주세요. 「이름 없음」 같은 이름은 사용할 수 없습니다.'
                    : tried && !looksLikeRealName(realName) && '실명을 입력해 주세요.'
                }
              >
                예매자 이름으로 쓰이고, 동아리 부원 명단에서 닉네임 옆에 표시됩니다.
              </Hint>
            </>
          )}

          {ask.birthDate && (
            <>
              <div className="ob__gap-26" />
              <span className="ob__label">생년월일</span>
              <input
                className={`lui-input${birthBad || (tried && birthProblem) ? ' lui-input--bad' : ''}`}
                type="date"
                value={birthDate}
                onChange={(e) => setBirthDate(e.target.value)}
                min="1925-01-01"
                max={new Date().toISOString().slice(0, 10)}
                autoComplete="bday"
              />
              <Hint bad={birthBad ? BIRTH_HINT[birthProblem] : tried && !birthDate && '생년월일을 선택해 주세요.'}>
                {birthDate
                  ? '나이대 통계에만 사용됩니다. 동아리나 다른 사람에게는 공개되지 않습니다.'
                  : '칸을 누르면 날짜를 선택할 수 있습니다. 나이대 통계에만 사용됩니다.'}
              </Hint>
            </>
          )}

          {ask.who && (
            <>
              <div className="ob__gap-26" />
              <span className="ob__label">현재 신분</span>
              <div className={`ob-who${tried && !who ? ' ob-who--bad' : ''}`}>
                {WHO.map((w) => (
                  <button
                    key={w.key}
                    type="button"
                    className={`ob-who__opt${w.key === who ? ' ob-who__opt--on' : ''}`}
                    aria-pressed={w.key === who}
                    onClick={() => setWho(w.key)}
                  >
                    {w.label}
                  </button>
                ))}
              </div>
              <Hint bad={tried && !who && '현재 신분을 선택해 주세요.'} />
              {who && !needsSchool && form.school && (
                <p className="ob__hint">
                  학교는 입력하지 않으셔도 됩니다. 가까운 공연은 지도에서 찾을 수 있습니다.
                </p>
              )}

              {/* 학교를 묻지 않는 사람에게는 이 칸이 안 뜹니다 */}
              {needsSchool && (
                <>
                  <div className="ob__gap-26" />
                  <PickerField
                    label="학교"
                    sheetTitle="학교 찾기"
                    value={school}
                    onChange={setSchool}
                    options={onboardingOptions.schools}
                    placeholder="학교 이름을 입력해 주세요"
                    bad={tried && !looksLikeSchoolName(school)}
                  />
                  <Hint
                    bad={
                      tried &&
                      !looksLikeSchoolName(school) &&
                      (school.trim() ? '학교 이름을 정확히 입력해 주세요.' : '학교를 선택해 주세요.')
                    }
                  />

                  <div className="ob__gap-26" />
                  <PickerField
                    label="학과"
                    sheetTitle="학과 찾기"
                    value={department}
                    onChange={setDepartment}
                    options={departmentOptions(school)}
                    placeholder="학과 이름을 입력해 주세요"
                    bad={tried && !looksLikeSchoolName(department)}
                  />
                  <Hint
                    bad={
                      tried &&
                      !looksLikeSchoolName(department) &&
                      (department.trim() ? '학과 이름을 정확히 입력해 주세요.' : '학과를 선택해 주세요.')
                    }
                  />
                </>
              )}

              {needsSchool && (
                <>
                  <div className="ob__gap-26" />
                  <p className="ob__notice">학교 · 학과가 목록에 없으면 직접 입력해 주세요.</p>
                </>
              )}
            </>
          )}

          {ask.phone && (
            <>
              {/*
                연락처.

                전에는 아예 안 물었습니다. 전화번호는 예매할 때 처음 받았고
                그 예매 줄에만 붙었습니다. 그래서 예매한 공연이 미뤄지거나
                취소돼도 연락할 길이 없었고, 운영진이 부원에게 알릴 길도
                없었습니다.

                둘 다 **안 적어도 넘어갑니다.** 가입을 막을 만큼의 것이
                아니고, 막으면 들어오다 말고 나갑니다. 나중에 마이에서
                채울 수 있습니다.
              */}
              <div className="ob__gap-26" />
              <span className="ob__label">연락처</span>
              <input
                className={`lui-input${phoneBad || (tried && !phoneOk) ? ' lui-input--bad' : ''}`}
                type="tel"
                inputMode="numeric"
                autoComplete="tel"
                value={phone}
                onChange={(e) => setPhone(formatPhone(e.target.value))}
                placeholder="휴대폰 번호를 입력해주세요"
                maxLength={13}
              />
              <Hint
                bad={
                  phoneBad
                    ? '실제 쓰는 휴대폰 번호를 입력해 주세요. 010-0000-0000 같은 번호는 사용할 수 없습니다.'
                    : tried && !phoneOk && '휴대폰 번호를 입력해 주세요.'
                }
              >
                공연이 연기되거나 취소될 때 안내해 드리는 번호입니다. 예매 확인에도 사용됩니다.
              </Hint>
            </>
          )}

          {ask.email && (
            <>
              <div className={ask.phone ? 'ob__gap-16' : 'ob__gap-26'} />
              {!ask.phone && <span className="ob__label">이메일</span>}
              <input
                className={`lui-input${emailBad || (tried && !emailOk) ? ' lui-input--bad' : ''}`}
                type="email"
                inputMode="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="이메일"
                maxLength={120}
              />
              <Hint
                bad={
                  emailBad
                    ? '이메일 주소를 다시 확인해 주세요. 예: name@example.com'
                    : tried && !emailOk && '이메일을 입력해 주세요.'
                }
              >
                예매 확인과 영수증을 받는 주소입니다.
              </Hint>
            </>
          )}

          {ask.agreed && (
            <>
              <div className="ob__gap-26" />
              <label className={`ob-agree${tried && !agreed ? ' ob-agree--bad' : ''}`}>
                <input
                  type="checkbox"
                  checked={agreed}
                  onChange={(e) => setAgreed(e.target.checked)}
                />
                <span className="ob-agree__text">
                  <button type="button" onClick={() => navigate(P.legal('terms'))}>
                    이용약관
                  </button>
                  과{' '}
                  <button type="button" onClick={() => navigate(P.legal('privacy'))}>
                    개인정보 처리방침
                  </button>
                  에 동의하고, 욕설 · 혐오 표현 · 괴롭힘 같은 불쾌한 내용을 올리지 않겠습니다.
                </span>
              </label>
            </>
          )}
        </div>
      </div>

      <div className="lui-bottombar lui-bottombar--stack">
        {tried && !ready && (
          <p className="ob__failed" role="alert">
            다음 항목을 확인해 주세요: {missing.map((key) => FIELD_NAME[key]).join(', ')}
          </p>
        )}
        {failed && (
          <p className="ob__failed" role="alert">
            {failed === 'login'
              ? '로그인이 만료되어 저장하지 못했습니다. 다시 로그인하셔도 입력하신 내용은 유지됩니다.'
              : '저장하지 못했습니다. 잠시 뒤에 다시 눌러 주세요.'}
          </p>
        )}
        <Button block className={ready && !sending ? '' : 'lui-btn--dim'} onClick={() => void submit()}>
          {sending ? '저장하는 중' : failed === 'login' ? '다시 로그인하기' : editing ? '저장' : '다음'}
        </Button>
      </div>
    </Phone>
  )
}

export default S1bOnboarding
