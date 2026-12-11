import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Sheet from '../components/Sheet.tsx'
import Button from '../components/Button.tsx'
import { P } from '../paths.ts'
import { getSession, signOut } from './kakao.ts'
import { callJoins, JoinApiError, NoServerError } from './bandyApi.ts'
import './DeleteAccount.css'

/**
 * 계정 삭제.
 *
 * 가입을 받는 앱은 **앱 안에서** 삭제를 끝낼 수 있어야 합니다 (Apple
 * 5.1.1(v), Google 도 같은 요구에 웹 주소를 하나 더 요구합니다). 고객센터로
 * 메일을 보내라는 안내만으로는 떨어집니다.
 *
 * 전에는 이 화면이 `signOut()` 만 불렀습니다. 그러면 이 기기에서 로그아웃만
 * 되고 서버에는 소속·팔로우·예매가 그대로 남습니다 — 화면에 적힌 말이
 * 거짓말이 됩니다. 지금은 서버(`delete-account`)가 지우고, 지우지 못하면
 * 지웠다고 말하지 않습니다.
 *
 * 무엇이 사라지고 무엇이 왜 남는지는 누르기 전에 적습니다. 특히 「내가
 * 혼자 만든 동아리는 같이 지워진다」 는 건 이름을 보고 눌러야 합니다 —
 * 동아리가 없어진 뒤에 알게 되면 되돌릴 수가 없습니다.
 */

/** 서버가 미리 세어 준 것 — 무엇이 같이 지워지는가 */
interface Preview {
  clubsRemoved: {
    clubId: string
    clubName: string
    kind: string
    eventCount: number
    /** 그 동아리를 팔로우하던 사람 수. 지우면 그 사람들 화면에서도 사라집니다 */
    followerCount?: number
  }[]
  clubsLeft: { clubId: string; clubName: string }[]
  handOverFirst: { clubId: string; clubName: string }[]
  phoneKnown: boolean
  pendingJoins: number
  follows: number
  reservationsRemoved: number
  reservationsKept: number
}

const DeleteAccount = ({ open, onClose }: { open: boolean; onClose: () => void }) => {
  const navigate = useNavigate()
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [preview, setPreview] = useState<Preview | null>(null)
  const [error, setError] = useState('')
  // 서버에 못 닿았을 때 다시 물어보는 길 — 숫자가 바뀌면 아래가 다시 돕니다
  const [tries, setTries] = useState(0)

  /*
    열 때 미리 물어봅니다. 삭제를 누른 뒤에 「동아리도 같이 지워집니다」 를
    보여 주면 이미 늦습니다.

    예매는 사람 id 가 아니라 연락처로 쌓입니다 (로그인 없이도 예매하니까요).
    그래서 들고 있는 연락처를 같이 보냅니다 — 없으면 서버가 예매를 못 찾고,
    그 사실을 화면이 적어 줍니다.
  */
  useEffect(() => {
    if (!open) return
    let alive = true
    setError('')
    setPreview(null)
    const saved = getSession()
    callJoins<{ preview: Preview }>('delete-account-preview', { phone: saved?.phone ?? '' })
      .then((res) => {
        if (alive) setPreview(res.preview)
      })
      .catch(() => {
        if (alive) setError('지금 서버에 닿지 않습니다. 잠시 뒤에 다시 열어 주세요.')
      })
    return () => {
      alive = false
    }
  }, [open, tries])

  const close = () => {
    setConfirming(false)
    setError('')
    onClose()
  }

  const remove = async () => {
    const saved = getSession()
    setBusy(true)
    setError('')
    try {
      await callJoins('delete-account', { phone: saved?.phone ?? '' })
    } catch (e) {
      setBusy(false)
      if (e instanceof JoinApiError && e.code === 'hand_over_first') {
        setError(
          '운영진이 나 혼자인 동아리에 부원이 남아 있습니다. 먼저 다른 운영진에게 운영을 넘기고 다시 시도해 주세요.',
        )
        return
      }
      if (e instanceof NoServerError) {
        setError('지금 서버에 닿지 않아 삭제하지 못했습니다. 잠시 뒤에 다시 시도해 주세요.')
        return
      }
      setError('삭제하지 못했습니다. 잠시 뒤에 다시 시도해 주세요.')
      return
    }
    // 서버가 지운 뒤에야 이 기기의 로그인을 버립니다
    signOut()
    setBusy(false)
    close()
    navigate(P.start())
  }

  const blocked = (preview?.handOverFirst.length ?? 0) > 0
  const goingClubs = preview?.clubsRemoved ?? []

  return (
    <Sheet open={open} title={confirming ? '정말 삭제할까요?' : '계정 삭제'} onClose={close}>
      {confirming ? (
        <div className="delacct">
          <p className="delacct__warn">
            삭제하면 되돌릴 수 없습니다. 같은 계정으로 다시 가입해도 예전 기록은 돌아오지
            않습니다.
          </p>

          {goingClubs.length > 0 && (
            <div className="delacct__with">
              <p className="delacct__with-head">내 계정과 함께 지워지는 동아리</p>
              <ul className="delacct__with-list">
                {goingClubs.map((c) => (
                  <li key={c.clubId}>
                    <b>{c.clubName}</b>
                    {c.eventCount > 0
                      ? ` · 올려 둔 공연 ${c.eventCount}개도 같이 사라집니다`
                      : ' · 올려 둔 공연은 없습니다'}
                    {/* 팔로워는 부원이 아닙니다. 승인 없이 누구나 할 수 있어서,
                        부원이 나 하나여도 밖에서 보고 있던 사람은 있을 수
                        있습니다. 그 사람들 화면에서도 이 동아리가 사라지니
                        몇 명인지는 누르기 전에 알아야 합니다. */}
                    {(c.followerCount ?? 0) > 0 && (
                      <span className="delacct__with-follow">
                        {` · 팔로우하던 ${c.followerCount}명이 더는 이 동아리를 볼 수 없게 됩니다`}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {preview && (
            <p className="delacct__count">
              {`팔로우 ${preview.follows}곳, 미처리 신청 ${preview.pendingJoins}건, 예매 ${preview.reservationsRemoved}건이 지워집니다.`}
              {preview.reservationsKept > 0 &&
                ` 지난 공연의 예매 기록 ${preview.reservationsKept}건은 보관 의무가 있어 남습니다.`}
              {!preview.phoneKnown &&
                ' 이 기기에 적어 둔 연락처가 없어서 예매 내역은 찾지 못했습니다 — 예매한 공연이 있으면 먼저 취소해 주세요.'}
            </p>
          )}

          {error && <p className="delacct__error">{error}</p>}

          <Button block variant="danger" disabled={busy} onClick={remove}>
            {busy ? '삭제하는 중…' : '삭제합니다'}
          </Button>
          <button type="button" className="delacct__back" onClick={() => setConfirming(false)}>
            그만두기
          </button>
        </div>
      ) : (
        <div className="delacct">
          <p className="delacct__terms">
            계정을 삭제하면 밴디에 저장된 내 정보가 지워집니다. 프로필(이름·학교·학과·사진),
            동아리 소속, 팔로우한 동아리, 아직 처리되지 않은 참여 신청, 그리고 날짜가 지나지
            않은 공연의 예매가 모두 사라집니다. 되돌릴 수 없고, 같은 계정으로 다시 가입해도
            예전 기록은 돌아오지 않습니다.
          </p>
          <p className="delacct__terms">
            내가 만들었고 부원이 나 혼자인 동아리는 계정과 함께 지워집니다. 운영을 넘길 사람이
            없기 때문입니다. 그 동아리에 올려 둔 공연과 그 동아리를 팔로우한 기록도 같이
            사라집니다. 부원이 있는 동아리는 그대로 남고 내 소속만 떨어지는데, 내가 마지막
            운영진이면 먼저 다른 운영진에게 운영을 넘겨야 삭제할 수 있습니다.
          </p>
          <p className="delacct__terms">
            날짜가 지난 공연의 예매와 입금 기록은 남습니다. 전자상거래법에 따라 5년간 보관해야
            하는 거래 기록이고, 그 안에 적힌 이름과 연락처도 함께 남습니다. 동아리끼리 함께
            공연한 교류 기록도 남습니다 — 사람에 대한 기록이 아니라 동아리 사이의 기록입니다.
          </p>

          {blocked && (
            <p className="delacct__error">
              {`「${preview?.handOverFirst.map((c) => c.clubName).join('」, 「')}」 의 운영진이 나 혼자입니다. 부원이 남아 있으니 먼저 다른 운영진에게 운영을 넘겨 주세요.`}
            </p>
          )}
          {error && <p className="delacct__error">{error}</p>}

          <p className="delacct__note">
            예매한 공연이 아직 남아 있으면 먼저 환불을 받으세요. 계정을 지우면 티켓을 열 수
            없습니다.
          </p>

          {error ? (
            // 무엇이 같이 지워지는지 모르는 채로는 지우지 않습니다
            <Button block onClick={() => setTries((n) => n + 1)}>
              다시 확인하기
            </Button>
          ) : (
            <Button block disabled={!preview || blocked} onClick={() => setConfirming(true)}>
              {preview ? '계속' : '확인하는 중…'}
            </Button>
          )}
        </div>
      )}
    </Sheet>
  )
}

export default DeleteAccount
