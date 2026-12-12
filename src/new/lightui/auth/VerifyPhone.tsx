import { useState } from 'react'
import Sheet from '../components/Sheet.tsx'
import Button from '../components/Button.tsx'
import { callJoins } from './bandyApi.ts'
import { getSession, pullProfile } from './kakao.ts'
import './VerifyPhone.css'

/**
 * 내 전화번호 확인.
 *
 * **이것은 번호 확인이고 본인확인이 아닙니다.** 이름도 생년월일도 묻지
 * 않습니다 — 「이 번호를 지금 들고 있는가」만 봅니다. 통신사 정보와
 * 대조하는 본인확인은 지정받은 기관만 할 수 있는 일이고, 밴디에는
 * 필요하지 않습니다 (server/lib/phoneAuthApi.js, docs/송금확인-전화인증.md).
 *
 * 메일 확인(VerifyEmail)과 같은 모양입니다. 다른 점 하나는 **코드 보내기도
 * 로그인한 사람만** 부른다는 것입니다 — 문자는 건당 돈이 나가서, 로그인
 * 전에 열려 있는 입구를 하나 더 만들지 않았습니다.
 */

/** 숫자만 남깁니다 — 서버도 같은 모양으로 봅니다 */
const digits = (v: string) => v.replace(/\D/g, '')

/** 010 으로 시작하는 열한 자리 */
const looksLikeMobile = (d: string) => /^01[016789]\d{7,8}$/.test(d)

/** `01012345678` 을 `010-1234-5678` 로 — 적는 동안 읽기 쉽게 */
function pretty(v: string): string {
  const d = digits(v).slice(0, 11)
  if (d.length < 4) return d
  if (d.length < 8) return `${d.slice(0, 3)}-${d.slice(3)}`
  return `${d.slice(0, 3)}-${d.slice(3, 7)}-${d.slice(7)}`
}

const VerifyPhone = ({ open, onClose }: { open: boolean; onClose: () => void }) => {
  const session = getSession()
  const [phone, setPhone] = useState(pretty(session?.phone ?? ''))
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
    if (!looksLikeMobile(digits(phone))) return setErr('휴대폰 번호를 다시 봐 주세요.')
    setBusy(true)
    try {
      const out = await callJoins<{ delivered?: boolean; devCode?: string }>('me-send-phone-code', {
        phone: digits(phone),
      })
      setSent(true)
      setNote(
        out.delivered
          ? '문자를 보냈어요. 5분 안에 넣어 주세요.'
          : // 문자 설정이 없는 환경에서는 서버가 코드를 그대로 돌려줍니다
            `문자 설정이 아직 없어서 화면으로 보여 드려요 — ${out.devCode ?? ''}`,
      )
    } catch (e) {
      /*
        문자 설정이 없으면 **번호 확인만** 안 됩니다. 예매는 그대로
        돌아갑니다 — 키 하나 없다고 예매까지 막히면 안 됩니다.
      */
      const kind = e && typeof e === 'object' && 'code' in e ? String(e.code) : ''
      setErr(
        kind === 'unauthorized'
          ? // 로그인이 풀렸는데 이 기기에는 아직 로그인한 것으로 남아 있는
            // 경우입니다. 「문자를 못 보냈다」 고 하면 번호를 다시 적어
            // 보게 되는데, 몇 번 해도 안 됩니다
            '로그인이 풀렸어요. 다시 로그인하고 해 주세요.'
          : kind === 'sms_not_configured'
            ? '지금은 번호 확인을 할 수 없어요. 번호는 그대로 저장되고, 예매도 그대로 됩니다.'
            : kind === 'cooldown'
              ? '방금 보냈어요. 1분 뒤에 다시 받아 주세요.'
              : kind === 'too_many_requests'
                ? '너무 여러 번 받았어요. 한 시간 뒤에 다시 해 주세요.'
                : kind === 'invalid_phone'
                  ? '휴대폰 번호를 다시 봐 주세요.'
                  : '문자를 보내지 못했어요.',
      )
    } finally {
      setBusy(false)
    }
  }

  const check = async () => {
    setErr('')
    if (!/^\d{6}$/.test(code.trim())) return setErr('여섯 자리를 넣어 주세요.')
    setBusy(true)
    try {
      await callJoins('me-verify-phone', { phone: digits(phone), code: code.trim() })
      await pullProfile()
      close()
    } catch (e) {
      const kind = e && typeof e === 'object' && 'code' in e ? String(e.code) : ''
      setErr(
        kind === 'unauthorized'
          ? '로그인이 풀렸어요. 다시 로그인하고 해 주세요.'
          : kind === 'expired'
            ? '코드가 만료됐어요. 다시 받아 주세요.'
            : kind === 'too_many_attempts'
              ? '여러 번 틀렸어요. 코드를 다시 받아 주세요.'
              : '코드가 맞지 않아요.',
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet open={open} title="전화번호 확인" onClose={close}>
      <div className="vphone">
        <p className="vphone__why">
          공연이 미뤄지거나 취소될 때 알려 드릴 번호예요. 예매 확인도 이 번호로 해요.
        </p>

        <input
          className="lui-input"
          type="tel"
          inputMode="numeric"
          autoComplete="tel"
          value={phone}
          onChange={(e) => setPhone(pretty(e.target.value))}
          placeholder="010-0000-0000"
          disabled={sent}
          maxLength={13}
        />

        {sent && (
          <>
            <div className="vphone__gap" />
            <input
              className="lui-input"
              inputMode="numeric"
              autoComplete="one-time-code"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="여섯 자리 번호"
            />
          </>
        )}

        {note && <p className="vphone__note">{note}</p>}
        {err && <p className="vphone__err">{err}</p>}

        <div className="vphone__gap" />
        <Button block disabled={busy} onClick={sent ? check : send}>
          {busy ? '잠시만요…' : sent ? '확인' : '인증번호 받기'}
        </Button>

        {sent && (
          <button type="button" className="vphone__again" onClick={() => setSent(false)}>
            번호를 잘못 적었어요
          </button>
        )}

        {/* 왜 이름을 안 묻는지 적어 둡니다 — 다른 데서 이름까지 받던
            사람은 여기가 덜 된 것으로 봅니다 */}
        <p className="vphone__small">
          이름이나 생년월일은 받지 않아요. 이 번호를 쓰고 있는지만 확인해요.
        </p>
      </div>
    </Sheet>
  )
}

export default VerifyPhone
