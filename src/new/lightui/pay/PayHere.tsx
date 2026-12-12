import { useState } from 'react'
import Button from '../components/Button.tsx'
import type { BankAccount } from './bankAccount.ts'
import './PayHere.css'

/**
 * 입금할 곳 — 눌러서 복사합니다.
 *
 * 입금 전인 티켓은 「입금하고 알려 주세요」 라고만 하고 어디로 얼마를
 * 보내는지는 안 보여 줬습니다. 계좌는 예매 직후의 입금 안내 화면에만
 * 있어서, 나중에 티켓을 다시 연 사람은 보낼 곳을 찾을 수 없었습니다.
 *
 * 계좌번호와 금액은 줄을 누르면 복사됩니다. 은행 앱에 붙여 넣는 것이
 * 이 두 가지입니다.
 */
const won = (n: number) => `${n.toLocaleString('ko-KR')}원`

type Copied = 'account' | 'amount' | 'blocked' | null

const PayHere = ({
  bank,
  amount,
  payerName,
  auto = false,
}: {
  bank: BankAccount
  /** 보낼 돈. 0 이면 금액 줄을 두지 않습니다 */
  amount: number
  /** 입금자명 — 운영진이 통장에서 이 이름으로 찾습니다 */
  payerName: string
  /** 입금이 들어오면 자동으로 확인되는 예매 — 이름이 한 글자라도 다르면 안 맞습니다 */
  auto?: boolean
}) => {
  const [copied, setCopied] = useState<Copied>(null)

  const copy = async (what: 'account' | 'amount', text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(what)
    } catch {
      // 앱 안 브라우저에서 막히는 때가 있습니다. 글자를 길게 눌러 복사할 수 있습니다
      setCopied('blocked')
    }
    window.setTimeout(() => setCopied(null), 1800)
  }

  return (
    <div className="lui-card payhere">
      <div className="payhere__row">
        <span className="payhere__k">은행</span>
        <span className="payhere__v">{bank.name}</span>
      </div>
      <button
        type="button"
        className="payhere__row payhere__row--tap"
        onClick={() => void copy('account', bank.account)}
      >
        <span className="payhere__k">계좌번호</span>
        <span className="payhere__v">
          {bank.account}
          <span className="payhere__hint">{copied === 'account' ? '복사했어요' : '복사'}</span>
        </span>
      </button>
      <div className="payhere__row">
        <span className="payhere__k">예금주</span>
        <span className="payhere__v">{bank.holder}</span>
      </div>
      {amount > 0 && (
        <button
          type="button"
          className="payhere__row payhere__row--tap"
          onClick={() => void copy('amount', String(amount))}
        >
          <span className="payhere__k">보낼 금액</span>
          <span className="payhere__v payhere__v--accent">
            {won(amount)}
            <span className="payhere__hint">{copied === 'amount' ? '복사했어요' : '복사'}</span>
          </span>
        </button>
      )}
      {payerName && (
        <div className="payhere__row">
          <span className="payhere__k">입금자명</span>
          <span className="payhere__v">{payerName}</span>
        </div>
      )}
      {auto && payerName && amount > 0 && (
        <p className="payhere__note">
          입금자명을 「{payerName.replace(/\s+/g, '')}」 그대로, {won(amount)}을 한 번에 보내시면 입금이
          자동으로 확인됩니다. 이름이나 금액이 다르면 운영진이 확인한 뒤에 티켓이 열립니다.
        </p>
      )}
      <Button variant="ghost" onClick={() => void copy('account', bank.account)}>
        {copied === 'account' ? '계좌번호를 복사했어요' : '계좌번호 복사'}
      </Button>
      {copied === 'blocked' && (
        <p className="payhere__note">복사가 막혀 있어요. 계좌번호를 길게 눌러 복사해 주세요.</p>
      )}
    </div>
  )
}

export default PayHere
