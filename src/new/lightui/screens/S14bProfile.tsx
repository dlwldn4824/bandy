import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Phone from '../components/Phone.tsx'
import TopBar from '../components/TopBar.tsx'
import Button from '../components/Button.tsx'
import Face from '../components/Face.tsx'
import PickerField from '../components/PickerField.tsx'
import { looksLikeRealName, looksLikeRealPhone, looksLikeSchoolName } from '../tickets/reservations.ts'
import { P } from '../paths.ts'
import { useGoBack } from '../useGoBack.ts'
import { getSession, saveProfile, pushProfile, KAKAO_DEFAULT_NAME } from '../auth/kakao.ts'
import { callJoins, NoServerError } from '../auth/bandyApi.ts'
import { shrink, uploadFailMessage } from '../photos.ts'
import { onboardingOptions, departmentOptions } from '../../mocks/auth.ts'
import { WHO, type WhoKey } from './S1bOnboarding.tsx'
import './S14bProfile.css'
import { formatPhone } from '../phone.ts'
import { BIRTH_HINT, birthDateProblem } from '../birthDate.ts'

/**
 * 프로필 고치기.
 *
 * 마이 맨 위의 내 줄을 누르면 **가입할 때 쓰던 온보딩**으로 갔습니다. 이미
 * 가입한 사람이 가입을 다시 하는 꼴이라, 제목이 「어디서 오셨어요?」 였고
 * 약관 동의에 다시 체크를 해야 저장이 됐습니다. 동의는 가입 때 한 번
 * 받는 것이지, 학과를 고치러 온 사람에게 다시 물을 것이 아닙니다.
 *
 * 그래서 고치는 화면을 따로 둡니다. 세 가지가 다릅니다.
 *
 *   · 적어 둔 값이 **이미 채워진 채로** 뜹니다 (빈 칸에서 시작하지 않습니다)
 *   · 사진을 올릴 수 있습니다 — 카카오 사진은 아직 안 고른 사람의 기본값입니다
 *   · 동의 칸이 없습니다
 *
 * 값은 **서버에서 읽습니다**(`me`). 기기 안의 것만 보면, 다른 기기에서
 * 고친 이름이 여기서는 옛 이름으로 보이고 저장하는 순간 되돌아갑니다.
 */

/** 서버에 적힌 내 줄 — 화면이 쓰는 칸만 */
interface ServerMe {
  nickname?: string
  realName?: string
  who?: string
  school?: string
  department?: string
  email?: string
  phone?: string
  birthDate?: string
  profileImage?: string
}

/** 010-1234-5678 꼴로 보여 줍니다. 저장은 숫자만 갑니다 */
const prettyPhone = formatPhone

const S14bProfile = () => {
  const navigate = useNavigate()
  const goBack = useGoBack()
  const session = getSession()

  // 카카오 기본 닉네임(「밴디 사용자」)은 채워 두지 않습니다 — 빈 칸이어야 고쳐 적습니다
  const [nickname, setNickname] = useState(session?.nickname === KAKAO_DEFAULT_NAME ? '' : (session?.nickname ?? ''))
  const [realName, setRealName] = useState(session?.realName ?? '')
  /*
    서버가 `who` 를 돌려주기 전까지의 값.

    null 로 두면 학교·학과 칸이 아예 안 그려집니다 — 적어 둔 학교가 있는
    사람에게 빈 화면을 보여 주는 셈이라, 고치러 온 사람이 「내 학교는
    어디 갔지」 가 됩니다. 학교가 적혀 있으면 일단 대학생으로 두고,
    서버가 답하면 거기 적힌 것으로 바뀝니다.
  */
  const [who, setWho] = useState<WhoKey | null>(session?.school ? 'student' : null)
  const [school, setSchool] = useState(session?.school ?? '')
  const [department, setDepartment] = useState(session?.department ?? '')
  const [email, setEmail] = useState(session?.email ?? '')
  const [phone, setPhone] = useState(prettyPhone(session?.phone ?? ''))
  const [photo, setPhoto] = useState(session?.profileImage ?? '')
  const [birthDate, setBirthDate] = useState(session?.birthDate ?? '')

  const [loading, setLoading] = useState(true)
  const [uploading, setUploading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState('')

  /*
    서버에 적힌 값으로 칸을 채웁니다.

    기기 안의 값으로 먼저 그려 두고(위의 useState), 서버가 답하면 덮습니다.
    그래야 느린 연결에서도 빈 칸이 아니라 아는 값이 먼저 보입니다.
  */
  useEffect(() => {
    let alive = true
    void (async () => {
      try {
        const out = await callJoins<{ user: ServerMe | null }>('me')
        if (!alive || !out.user) return
        const u = out.user
        if (u.nickname) setNickname(u.nickname)
        if (u.realName) setRealName(u.realName)
        // 지금은 없는 「직장인」 으로 저장된 분은 「그 외」 로 보입니다
        if (u.who) setWho(WHO.find((w) => w.key === u.who)?.key ?? 'other')
        if (u.school !== undefined) setSchool(u.school)
        if (u.department !== undefined) setDepartment(u.department)
        if (u.email !== undefined) setEmail(u.email)
        if (u.phone) setPhone(prettyPhone(u.phone))
        if (u.birthDate) setBirthDate(u.birthDate)
        if (u.profileImage) setPhoto(u.profileImage)
      } catch {
        // 서버가 없으면 기기 안의 값 그대로 — 고치고 저장하는 길은 열어 둡니다
      } finally {
        if (alive) setLoading(false)
      }
    })()
    return () => {
      alive = false
    }
  }, [])

  const birthProblem = birthDateProblem(birthDate)
  const birthBad = birthDate !== '' && !!birthProblem
  const needsSchool = WHO.find((w) => w.key === who)?.needsSchool ?? false
  const phoneDigits = phone.replace(/\D/g, '')
  // 실명 · 연락처는 예매자 확인에 그대로 쓰입니다 — 「이름 없음」 · 010-0000-0000 은 받지 않습니다
  const nameBad = realName.trim() !== '' && !looksLikeRealName(realName)
  const phoneBad = phoneDigits.length > 0 && !looksLikeRealPhone(phoneDigits)
  const ready =
    nickname.trim().length > 0 &&
    realName.trim().length > 0 &&
    !nameBad &&
    phoneDigits.length >= 10 &&
    !phoneBad &&
    !birthProblem &&
    (!needsSchool || (looksLikeSchoolName(school) && looksLikeSchoolName(department)))

  /**
   * 고른 자리에서 바로 올립니다.
   *
   * 저장을 눌러야 올라가게 하면, 안 누르고 나간 사람에게는 「바꿨는데
   * 안 바뀐」 사진이 남습니다. 서버도 올린 그 자리에서 내 줄에 적습니다.
   */
  const pickPhoto = async (file: File | undefined) => {
    if (!file || uploading) return
    setErr('')
    setUploading(true)
    try {
      const image = await shrink(file)
      const data = await callJoins<{ url: string }>('me-image', { image })
      setPhoto(data.url)
      // 마이와 동아리 명단이 보는 것은 기기 안의 값입니다 — 같이 적어 둡니다
      if (session) saveProfile({ ...session, profileImage: data.url })
    } catch (e) {
      if (e instanceof NoServerError) setErr('서버에 연결하지 못했습니다. 잠시 뒤에 다시 선택해 주세요.')
      else setErr(uploadFailMessage(e, '사진'))
    }
    setUploading(false)
  }

  const save = () => {
    if (!ready || !session || saving) return
    setSaving(true)
    const name = nickname.trim()

    saveProfile({
      ...session,
      nickname: name,
      realName: realName.trim(),
      initial: name.slice(0, 1),
      // 학교를 안 묻는 사람(직장인·그 외)은 비웁니다. 빈 값이 맞는 답입니다.
      school: needsSchool ? school.trim() : '',
      department: needsSchool ? department.trim() : '',
      email: email.trim(),
      phone: phoneDigits,
      birthDate,
      who: who ?? '',
      profileImage: photo,
    })

    /*
      서버에도 올립니다. 보낸 칸만 고쳐지고 안 보낸 칸은 그대로입니다
      (`userRecord.js` 의 `saveUser`) — 그래서 동의한 때는 여기서 건드려지지
      않습니다. 고치러 온 사람에게 동의를 다시 받는 꼴이 되면 안 됩니다.
    */
    pushProfile({
      nickname: name,
      realName: realName.trim(),
      who,
      school: needsSchool ? school.trim() : '',
      department: needsSchool ? department.trim() : '',
      email: email.trim(),
      phone: phoneDigits,
      birthDate,
    })

    goBack(P.me)
  }

  if (!session) {
    return (
      <Phone>
        <TopBar title="내 정보" fallback={P.me} />
        <div className="lui-body">
          <p className="pf__none">로그인하시면 프로필을 수정할 수 있습니다.</p>
          <Button block onClick={() => navigate(P.join)}>
            로그인하기
          </Button>
        </div>
      </Phone>
    )
  }

  return (
    <Phone>
      <TopBar title="내 정보" fallback={P.me} right={<span className="lui-topbar__side" />} />
      <div className="lui-body">
        <div className="ob">
          <div className="ob__gap-14" />
          <h1 className="ob__title">프로필 수정</h1>
          <div className="ob__gap-14" />
          <p className="ob__lead">현재 저장된 정보입니다. 수정하시면 다른 기기에도 똑같이 적용됩니다.</p>

          <div className="ob__gap-26" />
          <label className="pf-photo">
            <span className="pf-photo__face">
              <Face initial={nickname.slice(0, 1) || '·'} src={photo} />
            </span>
            <span className="pf-photo__side">
              <span className="pf-photo__word">
                {uploading ? '올리는 중…' : photo ? '사진 바꾸기' : '사진 올리기'}
              </span>
              <span className="pf-photo__hint">
                사진을 선택하면 바로 저장됩니다. 정사각형 사진을 권장합니다.
              </span>
            </span>
            <input
              type="file"
              accept="image/*"
              onChange={(e) => void pickPhoto(e.target.files?.[0])}
            />
          </label>
          {photo && !uploading && (
            <button
              type="button"
              className="pf-photo__clear"
              onClick={() => {
                setPhoto('')
                if (session) saveProfile({ ...session, profileImage: '' })
                pushProfile({ profileImage: '' })
              }}
            >
              사진 삭제
            </button>
          )}
          {err && <p className="pf__err">{err}</p>}

          <div className="ob__gap-26" />
          <span className="ob__label">닉네임</span>
          <input
            className="lui-input"
            value={nickname}
            onChange={(e) => setNickname(e.target.value)}
            placeholder="닉네임을 입력해주세요"
            maxLength={12}
          />

          <div className="ob__gap-16" />
          <span className="ob__label">실명</span>
          <input
            className={`lui-input${nameBad ? ' lui-input--bad' : ''}`}
            value={realName}
            onChange={(e) => setRealName(e.target.value)}
            placeholder="실명을 입력해주세요"
            autoComplete="name"
            maxLength={20}
          />
          <p className="ob__hint">
            {nameBad
              ? '실명을 입력해 주세요. 한 글자나 「이름 없음」 같은 이름은 사용할 수 없습니다.'
              : '예매자 이름으로 쓰이고, 동아리 부원 명단에서 닉네임 옆에 표시됩니다.'}
          </p>

          <div className="ob__gap-26" />
          <span className="ob__label">생년월일</span>
          <input
            className={`lui-input${birthBad ? ' lui-input--bad' : ''}`}
            type="date"
            value={birthDate}
            onChange={(e) => setBirthDate(e.target.value)}
            min="1925-01-01"
            max={new Date().toISOString().slice(0, 10)}
            autoComplete="bday"
          />
          <p className="ob__hint">{birthBad ? BIRTH_HINT[birthProblem] : '나이대 통계에만 사용됩니다. 동아리나 다른 사람에게는 공개되지 않습니다.'}</p>

          <div className="ob__gap-26" />
          <span className="ob__label">현재 신분</span>
          <div className="ob-who">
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

          {needsSchool && (
            <>
              <div className="ob__gap-26" />
              <PickerField
                label="학교"
                value={school}
                onChange={setSchool}
                options={onboardingOptions.schools}
                placeholder="학교를 선택해 주세요"
                sheetTitle="학교 선택"
              />
              <div className="ob__gap-26" />
              <PickerField
                label="학과"
                value={department}
                onChange={setDepartment}
                options={departmentOptions(school)}
                placeholder="학과를 선택해 주세요"
                sheetTitle="학과 선택"
              />
              {/* 저장이 왜 안 눌리는지 적습니다 */}
              {((school.trim() && !looksLikeSchoolName(school)) ||
                (department.trim() && !looksLikeSchoolName(department))) && (
                <p className="ob__hint">학교 · 학과 이름을 정확히 입력해 주세요. 두 글자 이상이어야 합니다.</p>
              )}
            </>
          )}
          {who && !needsSchool && (
            <p className="ob__hint">
              학교는 입력하지 않으셔도 됩니다.
            </p>
          )}

          <div className="ob__gap-26" />
          <span className="ob__label">연락처</span>
          <input
            className={`lui-input${phoneBad ? ' lui-input--bad' : ''}`}
            value={phone}
            onChange={(e) => setPhone(prettyPhone(e.target.value))}
            placeholder="휴대폰 번호를 입력해주세요"
            inputMode="numeric"
            autoComplete="tel"
          />
          <p className="ob__hint">
            공연이 연기되거나 취소될 때 안내해 드리는 번호입니다. 예매 확인에도 사용됩니다.
          </p>

          <div className="ob__gap-26" />
          <span className="ob__label">이메일</span>
          <input
            className="lui-input"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="hello@example.com"
            inputMode="email"
            autoComplete="email"
          />

          <div className="ob__gap-26" />
          <Button block disabled={!ready || saving || loading} onClick={save}>
            {loading ? '불러오는 중…' : saving ? '저장하는 중…' : '저장'}
          </Button>
          <div className="ob__gap-26" />
        </div>
      </div>
    </Phone>
  )
}

export default S14bProfile
