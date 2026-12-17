import { useState } from 'react'
import Sheet from '../components/Sheet.tsx'
import Button from '../components/Button.tsx'
import { isEmail, sendEmailCode, EmailSignInError } from './email.ts'
import { callJoins } from './bandyApi.ts'
import { getSession, pullProfile } from './kakao.ts'
import './VerifyEmail.css'

/**
 * 내 메일 주소 확인.
 *
 * 로그인과 **다른 길입니다.** 이메일 로그인(`verifyEmailCode`)은 코드가
 * 맞으면 `email:<주소>` 로 서명한 쪽지를 내주는데, 카카오로 들어온 사람이
 * 그걸 받으면 서버에서 다른 사람이 됩니다. 여기서는 쪽지를 안 받고,
 * 지금 로그인한 줄에 주소와 확인한 때만 적습니다 (`me-verify-email`).
 *
 * 코드 보내기는 같은 길을 씁니다 — 주소로 여섯 자리를 보내는 일이라
 * 신원과 상관이 없습니다.
 */

const VerifyEmail = ({ open, onClose }: { open: boolean; onClose: () => void }) => {
  const session = getSession()
  const [email, setEmail] = useState(session?.email ?? '')
  const [code, setCode] = useState('')
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  const [err, setErr] = useState('')

  const close = () => {
    setSent(false)
    setCode('')
    setErr('')
    setNote('')
    onClose()
  }

  const send = async () => {
    setErr('')
    if (!isEmail(email.trim())) return setErr('메일 주소를 다시 봐 주세요.')
    setBusy(true)
    try {
      const out = await sendEmailCode(email)
      setSent(true)
      setNote(
        out.delivered
          ? '코드를 보냈습니다. 10분 안에 넣어 주세요.'
          : // 메일 설정이 없는 환경에서는 서버가 코드를 그대로 돌려줍니다
            `메일 설정이 아직 없어서 화면으로 보여 드립니다: ${out.code ?? ''}`,
      )
    } catch (e) {
      setErr(e instanceof EmailSignInError ? e.message : '코드를 보내지 못했습니다.')
    } finally {
      setBusy(false)
    }
  }

  const check = async () => {
    setErr('')
    if (!/^\d{6}$/.test(code.trim())) return setErr('여섯 자리를 넣어 주세요.')
    setBusy(true)
    try {
      await callJoins('me-verify-email', { email: email.trim().toLowerCase(), code: code.trim() })
      await pullProfile()
      close()
    } catch {
      setErr('코드가 맞지 않습니다. 다시 받아 보세요.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet open={open} title="메일 주소 확인" onClose={close}>
      <div className="vmail">
        <p className="vmail__why">
          예매 확인과 영수증을 받는 주소입니다. 확인을 마치시면 카카오를 쓸 수 없게 되어도 이
          주소로 로그인하실 수 있습니다.
        </p>

        <input
          className="lui-input"
          type="email"
          inputMode="email"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="이메일"
          disabled={sent}
          maxLength={120}
        />

        {sent && (
          <>
            <div className="vmail__gap" />
            <input
              className="lui-input"
              inputMode="numeric"
              autoComplete="one-time-code"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="여섯 자리 코드"
            />
          </>
        )}

        {note && <p className="vmail__note">{note}</p>}
        {err && <p className="vmail__err">{err}</p>}

        <div className="vmail__gap" />
        <Button block disabled={busy} onClick={sent ? check : send}>
          {busy ? '확인하는 중…' : sent ? '확인' : '코드 받기'}
        </Button>

        {sent && (
          <button type="button" className="vmail__again" onClick={() => setSent(false)}>
            주소를 잘못 적었습니다
          </button>
        )}
      </div>
    </Sheet>
  )
}

export default VerifyEmail
