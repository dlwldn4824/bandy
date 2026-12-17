import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Phone from '../components/Phone.tsx'
import TopBar from '../components/TopBar.tsx'
import Button from '../components/Button.tsx'
import { P } from '../paths.ts'
import { useMembership, setMembership } from '../auth/membership.ts'
import { callJoins, JoinApiError, NoServerError } from '../auth/bandyApi.ts'
import { objectParticle } from '../korean.ts'
import './S33SchoolVerify.css'

/**
 * 학교 인증 — 동아리에 학교 딱지를 다는 화면.
 *
 * 전에는 「공식 인스타그램 계정에서 코드를 밴디로 보내 주세요」 였습니다.
 * 밴디 계정이 DM 을 받아야 하고 사람이 그걸 봐야 해서, 실제로는 아무도
 * 끝내지 못했습니다. `ac.kr` 메일함은 그 학교 사람만 여니까 그거면 됩니다.
 *
 * 학교가 없는 밴드는 이 화면에 올 일이 없습니다. 딱지가 없어도 부원을 받고
 * 공연을 올립니다 — 막는 값이 아니라 보여 주는 값입니다.
 */

const MESSAGES: Record<string, string> = {
  not_a_school_mail: '학교에서 받은 메일 주소여야 합니다.',
  no_school: '동아리에 학교가 등록되어 있지 않아 학교 인증을 할 수 없습니다.',
  school_check_failed: '이 학교의 메일 주소를 지금 확인하지 못했습니다. 잠시 뒤에 다시 해 주세요.',
  too_many_requests: '요청이 너무 많습니다. 한 시간쯤 뒤에 다시 해 주세요.',
  already_verified: '이미 인증된 동아리입니다.',
  cooldown: '조금 뒤에 다시 받을 수 있습니다.',
  send_failed: '메일을 보내지 못했습니다. 잠시 뒤에 다시 해 주세요.',
  no_pending_code: '코드를 먼저 받아 주세요.',
  expired: '코드가 만료됐습니다. 다시 받아 주세요.',
  too_many_attempts: '여러 번 틀렸습니다. 코드를 다시 받아 주세요.',
  wrong_code: '코드가 맞지 않습니다.',
  invalid_input: '6자리 숫자를 입력해 주세요.',
  not_manager: '운영진만 인증할 수 있습니다.',
  // 서버에 메일 설정이 아직 없습니다. 「잠시 뒤에」 라고 하면 몇 번을
  // 다시 해도 같은 자리에 섭니다.
  email_not_configured: '학교 인증 메일이 아직 준비되지 않았습니다. 조금 더 기다려 주세요.',
}

const S33SchoolVerify = () => {
  const navigate = useNavigate()
  const { membership, isManager } = useMembership()

  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [sent, setSent] = useState(false)
  /** 메일 설정이 없을 때만 — 로그인과 같은 방식입니다 */
  const [shown, setShown] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  if (!membership || !isManager) {
    return (
      <Phone>
        <TopBar title="학교 인증" fallback={P.clubProfile} />
        <div className="lui-body">
          <p className="s33__none">동아리 운영진만 인증할 수 있습니다.</p>
        </div>
      </Phone>
    )
  }

  if (membership.verified) {
    return (
      <Phone>
        <TopBar title="학교 인증" fallback={P.clubProfile} />
        <div className="lui-body">
          <div className="s33">
            <span className="s33__badge">인증됨</span>
            <h1 className="s33__title">
              <b>{membership.clubName}</b>
              <br />
              학교 인증 배지가 표시됩니다
            </h1>
            {membership.verifiedDomain && (
              <p className="s33__lead">@{membership.verifiedDomain} 메일로 확인했습니다.</p>
            )}
            <p className="s33__lead">
              동아리 페이지와 동아리 찾기에서 학교 이름 옆에 「학교 인증」 이 보입니다.
            </p>
          </div>
        </div>
        <div className="lui-bottombar">
          <Button block onClick={() => navigate(P.clubProfile)}>
            돌아가기
          </Button>
        </div>
      </Phone>
    )
  }

  const fail = (e: unknown) => {
    if (e instanceof NoServerError) return setErr('서버에 연결하지 못했습니다.')
    if (e instanceof JoinApiError) {
      // 다른 학교 메일이면 어느 주소여야 하는지까지 말합니다. 「안 돼요」 만
      // 듣고는 무엇을 고쳐야 하는지 알 수 없습니다
      if (e.code === 'school_mismatch') {
        const detail = (e.detail ?? {}) as { school?: string; expected?: string[] }
        const school = detail.school || '동아리에 등록된 학교'
        const want = (detail.expected ?? []).map((d) => `@${d}`).join(' 또는 ')
        return setErr(
          want
            ? `${school} 메일이 아닙니다. ${want} 로 끝나는 주소를 입력해 주세요.`
            : `${school} 메일이 아닙니다. 그 학교에서 받은 메일 주소를 입력해 주세요.`,
        )
      }
      return setErr(MESSAGES[e.code] ?? '처리하지 못했습니다.')
    }
    setErr('처리하지 못했습니다.')
  }

  const send = async () => {
    if (busy) return
    setErr('')
    setBusy(true)
    try {
      const data = await callJoins<{ delivered?: boolean; devCode?: string }>('verify-school-send', {
        clubId: membership.clubId,
        email: email.trim().toLowerCase(),
      })
      setSent(true)
      setShown(typeof data.devCode === 'string' ? data.devCode : null)
    } catch (e) {
      fail(e)
    }
    setBusy(false)
  }

  const check = async () => {
    if (busy) return
    setErr('')
    setBusy(true)
    try {
      const data = await callJoins<{ domain?: string }>('verify-school-check', {
        clubId: membership.clubId,
        code: code.trim(),
      })
      setMembership({ ...membership, verified: true, verifiedDomain: data.domain ?? '' })
    } catch (e) {
      fail(e)
    }
    setBusy(false)
  }

  return (
    <Phone>
      <TopBar title="학교 인증" fallback={P.clubProfile} />
      <div className="lui-body">
        <div className="s33">
          <h1 className="s33__title">
            학교 메일로
            <br />
            <b>{membership.clubName}</b>
            {objectParticle(membership.clubName)} 확인합니다
          </h1>
          <p className="s13__lead s33__lead">
            동아리에 등록한 학교에서 받은 메일이어야 합니다. 확인되면 동아리 페이지와
            동아리 찾기에서 학교 이름 옆에 「학교 인증」 배지가 표시됩니다.
          </p>

          <label className="lui-field">
            <span className="lui-field__label">학교 메일</span>
            <input
              className="lui-input"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@school.ac.kr"
              disabled={sent}
              autoFocus
            />
          </label>

          {sent && (
            <>
              {shown && (
                <p className="s33__dev">메일 발송 설정이 아직 없습니다. 이번 코드는 {shown} 입니다.</p>
              )}
              <label className="lui-field">
                <span className="lui-field__label">인증 코드</span>
                <input
                  className="lui-input"
                  inputMode="numeric"
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="000000"
                />
              </label>
            </>
          )}

          {err && <p className="s33__err">{err}</p>}

          <p className="s33__note">
            학교가 없는 밴드는 인증하지 않아도 됩니다. 배지만 표시되지 않고 다른 기능은 같습니다.
          </p>
        </div>
      </div>

      <div className="lui-bottombar">
        {sent ? (
          <Button block disabled={code.length !== 6 || busy} onClick={check}>
            {busy ? '확인 중…' : '확인'}
          </Button>
        ) : (
          <Button block disabled={!email.trim() || busy} onClick={send}>
            {busy ? '보내는 중…' : '코드 받기'}
          </Button>
        )}
      </div>
    </Phone>
  )
}

export default S33SchoolVerify
