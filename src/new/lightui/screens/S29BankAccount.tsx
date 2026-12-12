import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Phone from '../components/Phone.tsx'
import TopBar from '../components/TopBar.tsx'
import SectionHeader from '../components/SectionHeader.tsx'
import Button from '../components/Button.tsx'
import { P } from '../paths.ts'
import { useMembership } from '../auth/membership.ts'
import { JoinApiError, NoServerError } from '../auth/bandyApi.ts'
import { bankProblem, useBankAccount, type BankAccount } from '../pay/bankAccount.ts'
import DepositHook from '../pay/DepositHook.tsx'
import { useGoBack } from '../useGoBack.ts'
import './S29BankAccount.css'

/**
 * S29 입금 계좌 — 예매자가 돈을 보낼 곳.
 *
 * 이 화면이 없어서 운영진이 **예매를 영영 열 수 없었습니다.** 공연 상태
 * 화면은 「계좌를 등록해야 예매자가 돈을 보낼 수 있습니다」 라고 하는데,
 * 등록할 자리가 어디에도 없었습니다.
 *
 * 그다음에 둘이 더 났습니다.
 *
 *   1. 적은 값이 **기기에만** 남았습니다. 예매자 화면에는 없고, 폰을
 *      바꾸면 사라졌습니다. 이제 서버에 남습니다
 *   2. **어느 동아리 계좌인지 말하지 않았습니다.** 동아리를 둘 운영하는
 *      사람에게 계좌 하나를 적으라고 하면, 노을 공연 티켓값이 멜로딕
 *      계좌로 들어옵니다. 이제 동아리를 골라 각각 적습니다
 *
 * 계좌번호는 숨길 값이 아닙니다 — 예매자에게 보여 줘야 하는 값입니다.
 * 다만 **바꾸는 것**은 운영진만 할 수 있어야 해서 운영 화면 아래 두고,
 * 서버도 운영진만 통과시킵니다 (`clubJoins` 의 `bank-save`).
 */
const S29BankAccount = () => {
  const navigate = useNavigate()
  const goBack = useGoBack(P.console)
  const { membership, memberships } = useMembership()

  /** 계좌를 적을 수 있는 동아리 — 내가 운영진인 곳만입니다 */
  const mine = memberships.filter((m) => m.role === 'manager')

  /**
   * 어느 동아리 계좌를 적는지는 **이 화면 안에서만** 고릅니다.
   *
   * 보고 있는 동아리를 통째로 바꾸면, 계좌 하나 적으러 들어왔다가
   * 운영 화면·공연 목록이 다 다른 동아리로 넘어가 있습니다.
   */
  const [picked, setPicked] = useState(
    () => membership?.clubId ?? mine[0]?.clubId ?? '',
  )
  const clubId = mine.some((m) => m.clubId === picked) ? picked : mine[0]?.clubId ?? ''
  const club = mine.find((m) => m.clubId === clubId) ?? null

  const { bank, ready, loading, setBankAccount, forgetBankAccount } = useBankAccount(clubId)

  // 안 보고 있는 동아리도 「등록됨」 인지 보여야 하는데, 그건 줄마다
  // 붙은 `ClubBankTag` 가 각자 물어봅니다.

  const [name, setName] = useState('')
  const [account, setAccount] = useState('')
  const [holder, setHolder] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  /** 동아리를 바꾸거나 서버 값이 들어오면 적힌 것을 그 동아리 것으로 맞춥니다 */
  useEffect(() => {
    setName(bank?.name ?? '')
    setAccount(bank?.account ?? '')
    setHolder(bank?.holder ?? '')
    setError('')
  }, [clubId, bank?.name, bank?.account, bank?.holder])

  const draft: BankAccount = { name, account, holder }
  const problem = bankProblem(draft)
  const canSave = problem === null && !busy && clubId !== ''

  const save = async () => {
    if (!canSave) return
    setBusy(true)
    setError('')
    try {
      await setBankAccount(draft)
      // 저장하면 들어온 화면으로 나갑니다. 이 화면에 남아 있으면 됐는지 안 됐는지
      // 버튼 글자를 다시 봐야 압니다
      goBack()
    } catch (e) {
      setError(messageFor(e))
    } finally {
      setBusy(false)
    }
  }

  const clear = async () => {
    setBusy(true)
    setError('')
    try {
      await forgetBankAccount()
    } catch (e) {
      setError(messageFor(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Phone>
      <TopBar fallback={P.console} title="입금 계좌" />
      <div className="lui-body">
        <div className="s29">
          <div className="s29__gap-14" />
          <p className="s29__lead">
            예매자가 입금하는 계좌입니다. 입금 안내와 정산 화면에 그대로 표시되니{' '}
            <b>동아리 계좌</b>를 적어 주세요. <b>동아리마다 따로</b> 둡니다.
          </p>

          {/* 운영진인 동아리가 없으면 적을 곳이 없습니다. 적게 해 두면
              저장을 눌러도 아무 일이 없는 화면이 됩니다. */}
          {mine.length === 0 && (
            <>
              <div className="s29__gap-26" />
              <div className="lui-card s29__none">
                <p className="s29__none-title">계좌를 적을 동아리가 없어요</p>
                <p className="s29__none-body">
                  계좌는 동아리마다 둡니다. 동아리를 등록하거나 운영진이 되시면 이 화면에서
                  등록하실 수 있습니다.
                </p>
                <div className="s29__gap-14" />
                <Button block variant="ghost" onClick={() => navigate(P.clubs)}>
                  동아리 등록하기
                </Button>
              </div>
            </>
          )}

          {mine.length > 0 && (
            <>
              {/* 동아리가 둘 이상이면 고르는 자리를 둡니다. 하나뿐이면
                  고를 게 없으니 이름만 적습니다 — 누를 것이 없는 버튼을
                  만들지 않습니다. */}
              <div className="s29__gap-26" />
              <SectionHeader
                title="어느 동아리 계좌인가요"
                aside={mine.length > 1 ? `${mine.length}곳` : undefined}
              />
              {mine.length > 1 ? (
                <div className="s29-pick">
                  {mine.map((m) => (
                    <button
                      key={m.clubId}
                      type="button"
                      className={`s29-pick__row${m.clubId === clubId ? ' s29-pick__row--on' : ''}`}
                      onClick={() => setPicked(m.clubId)}
                    >
                      <span className="s29-pick__name">{m.clubName}</span>
                      <ClubBankTag clubId={m.clubId} />
                    </button>
                  ))}
                </div>
              ) : (
                <div className="lui-card s29__one">
                  <span className="s29-pick__name">{club?.clubName}</span>
                  <ClubBankTag clubId={clubId} />
                </div>
              )}

              <div className="s29__gap-26" />
              <SectionHeader title={`${club?.clubName ?? '동아리'} 계좌`} />

              <span className="s29__label">은행</span>
              <input
                className="lui-input"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="예) 국민"
                maxLength={20}
              />

              <div className="s29__gap-14" />
              <span className="s29__label">계좌번호</span>
              <input
                className="lui-input"
                value={account}
                onChange={(e) => setAccount(e.target.value)}
                placeholder="숫자와 - 만"
                inputMode="numeric"
                maxLength={30}
              />

              <div className="s29__gap-14" />
              <span className="s29__label">예금주</span>
              <input
                className="lui-input"
                value={holder}
                onChange={(e) => setHolder(e.target.value)}
                placeholder="통장에 적힌 이름 그대로"
                maxLength={30}
              />

              {/* 무엇이 모자란지 적습니다. 저장 버튼만 흐려 두면 왜 안
                  눌리는지 알 길이 없습니다. */}
              {(error || (problem && (name || account || holder))) && (
                <>
                  <div className="s29__gap-14" />
                  <p className="s29__error">{error || problem}</p>
                </>
              )}

              <div className="s29__gap-26" />
              {/* 적은 것이 예매자에게 어떻게 보이는지 그대로 보여 줍니다 —
                  오타는 여기서 잡혀야 합니다. 보내고 나면 늦습니다. */}
              <SectionHeader title="예매자에게 이렇게 보입니다" />
              <div className="lui-card s29__preview">
                <div className="s29__row">
                  <span className="s29__k">받는 동아리</span>
                  <span className="s29__v">{club?.clubName ?? '—'}</span>
                </div>
                <div className="s29__row">
                  <span className="s29__k">은행</span>
                  <span className="s29__v">{name.trim() || '—'}</span>
                </div>
                <div className="s29__row">
                  <span className="s29__k">계좌번호</span>
                  <span className="s29__v">{account.trim() || '—'}</span>
                </div>
                <div className="s29__row">
                  <span className="s29__k">예금주</span>
                  <span className="s29__v">{holder.trim() || '—'}</span>
                </div>
              </div>

              <div className="s29__gap-26" />
              <p className="s29__notice">
                계좌가 없으면 예매를 열 수 없습니다. 돈을 받을 곳이 없는 공연을 팔 수는
                없으니까요. 적은 계좌는 서버에 남아, 다른 기기에서도 예매자에게 그대로
                보입니다.
              </p>

              {ready && (
                <>
                  <div className="s29__gap-14" />
                  <button type="button" className="s29__clear" disabled={busy} onClick={clear}>
                    등록한 계좌 지우기
                  </button>
                </>
              )}

              {/* 통장이 있어야 넘겨받을 알림도 있습니다 */}
              {ready && clubId && (
                <>
                  <div className="s29__gap-26" />
                  <DepositHook clubId={clubId} />
                </>
              )}
            </>
          )}
        </div>
      </div>

      <div className="lui-bottombar lui-bottombar--stack">
        <Button block disabled={!canSave || mine.length === 0} onClick={save}>
          {busy ? '저장하는 중' : loading ? '불러오는 중' : '저장하기'}
        </Button>
        <button type="button" className="s29__back" onClick={() => navigate(P.console)}>
          운영으로 돌아가기
        </button>
      </div>
    </Phone>
  )
}

/** 그 동아리에 계좌가 적혀 있는지 — 「둘 다 됐나」 를 한눈에 봅니다 */
const ClubBankTag = ({ clubId }: { clubId: string }) => {
  const { ready, loading } = useBankAccount(clubId)
  return (
    <span className={`s29-pick__tag${ready ? ' s29-pick__tag--on' : ''}`}>
      {loading ? '확인 중' : ready ? '등록됨' : '아직 없음'}
    </span>
  )
}

/** 서버가 거절한 까닭을 사람 말로 */
function messageFor(e: unknown): string {
  if (e instanceof NoServerError) {
    return '서버에 연결하지 못했어요. 잠시 뒤 다시 저장해 주세요.'
  }
  if (e instanceof JoinApiError) {
    if (e.code === 'not_manager') return '이 동아리 운영진만 계좌를 바꿀 수 있어요.'
    if (e.code === 'invalid_bank') return '적은 값으로는 돈을 보낼 수 없어요. 다시 봐 주세요.'
    if (e.code === 'too_many_requests') return '너무 자주 바꿨어요. 잠시 뒤 다시 해 주세요.'
  }
  return '저장하지 못했어요. 잠시 뒤 다시 해 주세요.'
}

export default S29BankAccount
