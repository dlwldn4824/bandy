import { useEffect, useState } from 'react'
import Sheet from '../components/Sheet.tsx'
import Icon from '../components/Icon.tsx'
import { canShareHere, copyLink, shareBySms, shareHere } from '../share/share.ts'
import type { ClubRole } from '../auth/membership.ts'
import { inviteLink, inviteText, useManagerInvite } from './invite.ts'
import './InviteSheet.css'

/**
 * 부원·운영진 초대 시트.
 *
 * 「마이 > 내 동아리의 참여 코드를 올려 주세요」 로 사람을 다른 화면에 보내지
 * 않습니다. 부르려고 들어온 자리에서 코드를 보여 주고, 복사·문자·공유까지
 * 거기서 끝냅니다. 운영진이 「부원을 부르자」 고 생각하는 자리 — 부원 화면,
 * 공연 관리, 들어온 신청, 동아리 공유 — 어디서나 이 시트가 열립니다.
 *
 * 맨 위에서 고르는 것은 **누구로 부를까**이고, 고르면 **코드가 바뀝니다.**
 * 부원 코드는 동아리에 하나라 단톡에 올려 두고 계속 씁니다. 운영진 코드는
 * 그 자리에서 새로 받고, 한 사람이 쓰면 사라집니다 (`invite.ts`). 그 코드로
 * 온 사람은 승인 없이 바로 운영진이 됩니다.
 */
const InviteSheet = ({
  clubId,
  clubName,
  code,
  defaultRole,
  open,
  onClose,
}: {
  clubId: string
  clubName: string
  /** 부원 코드 — 동아리에 하나입니다 (소속에 들어 있습니다) */
  code: string
  /**
   * 열면서 미리 골라 두는 역할.
   *
   * 「운영진 초대」 로 들어온 자리에서는 운영진이 눌린 채로 열려야 합니다 —
   * 그 버튼을 누른 사람은 이미 무엇을 할지 정했습니다.
   */
  defaultRole?: ClubRole
  open: boolean
  onClose: () => void
}) => {
  const [role, setRole] = useState<ClubRole>(defaultRole ?? 'member')
  const { invite, issue, renew, renewMember } = useManagerInvite(clubId, open)
  /** 부원 코드를 새로 받을지 묻는 중 */
  const [asking, setAsking] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  /** 운영진 코드를 못 받은 까닭 — 코드 자리에 그대로 적습니다 */
  const [stuck, setStuck] = useState('')

  const say = (text: string) => {
    setToast(text)
    window.setTimeout(() => setToast(null), 2200)
  }

  const getManagerCode = async (fresh = false) => {
    setStuck('')
    const r = fresh ? await renew() : await issue()
    if (r === 'manager_limit') setStuck('운영진 인원이 가득 찼습니다. 한 명을 부원으로 변경한 뒤 초대해 주세요.')
    else if (r === 'failed') setStuck('코드를 받지 못했습니다. 잠시 뒤에 다시 눌러 주세요.')
    else if (fresh) say('새 코드로 바꿨습니다. 전에 보낸 코드는 쓸 수 없습니다')
  }

  useEffect(() => {
    if (!open) return
    // 열 때마다 들어온 자리에 맞춥니다 — 「운영진 초대」 로 열었으면 운영진부터
    const first = defaultRole ?? 'member'
    setRole(first)
    setStuck('')
    setAsking(false)
    if (first === 'manager') void getManagerCode()
    // 열 때 한 번만 맞춥니다. role 을 보고 다시 돌면 사람이 고른 것을 되돌립니다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, defaultRole])

  const asManager = role === 'manager'
  /** 지금 보여 줄 코드. 운영진 코드는 아직 못 받았으면 비어 있습니다 */
  // 부원 코드는 서버가 준 값이 먼저입니다 — 새로 받았으면 소속에 든 값은 옛것입니다
  const shown = asManager ? invite.code : invite.memberCode || code
  const link = inviteLink(shown)
  const text = inviteText(clubName, shown, role)
  const until = invite.expiresAt
    ? new Date(invite.expiresAt).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric' })
    : ''

  const pick = (next: ClubRole) => {
    if (next === role) return
    setRole(next)
    setAsking(false)
    if (next === 'manager' && !invite.code) void getManagerCode()
  }

  return (
    <Sheet open={open} title="부원 초대" onClose={onClose}>
      <p className="inv__who">
        {clubName}
        <span className="inv__when">
          {asManager
            ? '코드로 온 사람은 바로 운영진이 되고, 운영진에게 알림이 갑니다'
            : '링크로 온 사람은 바로 부원이 되고, 운영진에게 알림이 갑니다'}
        </span>
      </p>

      {/* 받고 나서 올리는 것과, 부를 때 정해 두는 것은 다릅니다.
          집행부를 넘길 때는 부르는 자리에서 이미 정해져 있어야 합니다 */}
      <div className="inv__roles">
        <button
          type="button"
          className={`inv-role${asManager ? '' : ' inv-role--on'}`}
          aria-pressed={!asManager}
          onClick={() => pick('member')}
        >
          <b>부원으로</b>
          <span>공연과 부원 목록을 봅니다</span>
        </button>
        <button
          type="button"
          className={`inv-role${asManager ? ' inv-role--on' : ''}`}
          aria-pressed={asManager}
          onClick={() => pick('manager')}
        >
          <b>운영진으로</b>
          <span>공연을 올리고 정산까지 합니다</span>
        </button>
      </div>

      {/* 한 덩어리로 이어 쓰면 읽다가 놓칩니다 — 문장마다 줄을 바꾸고, 쓰는 법과 조심할 것을 한 칸 띄웁니다 */}
      <p className="lui-menu__note inv__lines">
        {asManager
          ? `한 사람만 쓸 수 있는 코드입니다.\n쓰면 사라지고${until ? `, ${until}까지 안 써도 사라집니다` : ''}.\n\n이 코드로 온 사람은 승인 없이 바로 운영진이 됩니다.\n믿을 수 있는 사람에게만 보내 주세요.`
          : '계속 사용할 수 있는 코드입니다.\n단체 채팅방에 공유해 주세요.\n\n이 링크나 코드로 온 사람은 승인 없이 바로 부원이 됩니다.\n모르는 사람이 가입하면 부원 관리에서 내보낼 수 있습니다.'}
      </p>

      {/* 코드가 주인공입니다 — 눌러서 복사하고, 눈으로도 불러 줄 수 있게 */}
      {shown ? (
        <button
          type="button"
          className="inv__code"
          onClick={async () => {
            // 코드만 복사하면 받은 사람이 어디에 넣을지 모릅니다 — 누르면 바로 가입되는 링크를 복사합니다
            const r = await copyLink(link)
            say(
              r === 'copied'
                ? asManager
                  ? '운영진 초대 링크를 복사했습니다'
                  : '초대 링크를 복사했습니다'
                : '복사가 막혀 있습니다. 코드를 길게 눌러 복사해 주세요',
            )
          }}
        >
          <span className="inv__code-value">{shown}</span>
          <span className="inv__code-copy">링크 복사</span>
        </button>
      ) : (
        <p className="inv__code inv__code--wait">{stuck || '운영진 코드를 받는 중…'}</p>
      )}

      {/* 엉뚱한 곳에 보냈으면 그 코드를 죽일 수 있어야 합니다 */}
      {asManager && (shown || stuck) && (
        <button type="button" className="inv__renew" onClick={() => void getManagerCode(Boolean(shown))}>
          {shown ? '새 코드로 바꾸기' : '다시 받기'}
        </button>
      )}

      {/* 부원 코드가 엉뚱한 곳에 퍼졌으면 바꿀 수 있어야 합니다.
          운영진에게만 보입니다 — 서버가 코드를 준 사람이 운영진입니다 */}
      {!asManager && invite.memberCode && !asking && (
        <button type="button" className="inv__renew" onClick={() => setAsking(true)}>
          새 코드로 바꾸기
        </button>
      )}
      {!asManager && asking && (
        <div className="inv__ask">
          <p>
            새 코드로 바꾸시면 전에 올린 링크와 코드로는 가입할 수 없습니다. 단체 채팅방에 새 링크를 다시 공유해 주세요.
          </p>
          <div className="inv__ask-row">
            <button type="button" onClick={() => setAsking(false)}>
              그대로 두기
            </button>
            <button
              type="button"
              className="inv__ask-go"
              onClick={async () => {
                setAsking(false)
                const r = await renewMember()
                say(
                  r === 'ok'
                    ? '새 코드로 바꿨습니다. 전에 보낸 링크는 쓸 수 없습니다'
                    : '코드를 바꾸지 못했습니다. 잠시 뒤에 다시 눌러 주세요',
                )
              }}
            >
              바꾸기
            </button>
          </div>
        </div>
      )}
      {/* 떠 있는 말풍선은 아래 아이콘을 가립니다 — 자리를 차지하게 둡니다 */}
      {toast && <p className="inv__said">{toast}</p>}

      {/* 규칙 5 — 56px 원형 아이콘 버튼 + 아래 라벨 */}
      <div className={`lui-share inv__ways${shown ? '' : ' inv__ways--off'}`} aria-disabled={!shown}>
        {canShareHere() && (
          <button
            type="button"
            className="lui-share__item"
            onClick={async () => {
              const r = await shareHere(`${clubName} 초대`, text, link)
              if (r === 'failed') say('공유를 열지 못했습니다')
            }}
          >
            <span className="lui-share__circle">
              <Icon name="share" size={22} />
            </span>
            <span className="lui-share__label">공유</span>
          </button>
        )}
        <button type="button" className="lui-share__item" onClick={() => shareBySms(text, link)}>
          <span className="lui-share__circle">
            <Icon name="share-sms" size={22} />
          </span>
          <span className="lui-share__label">문자</span>
        </button>
        <button
          type="button"
          className="lui-share__item"
          onClick={async () => {
            const r = await copyLink(`${text}\n${link}`)
            say(
              r === 'copied'
                ? '초대 문구를 복사했습니다. 단체 채팅방에 붙여 넣어 주세요'
                : '복사가 막혀 있습니다. 코드를 직접 알려 주셔도 됩니다',
            )
          }}
        >
          <span className="lui-share__circle">
            <Icon name="share-link" size={22} />
          </span>
          <span className="lui-share__label">초대 문구</span>
        </button>
      </div>

      {!canShareHere() && (
        <p className="inv__note">
          카카오톡으로 보내려면 「초대 문구」를 복사해 붙여 넣어 주세요.
          <br />
          휴대폰에서는 「공유」를 누르면 카카오톡을 바로 고를 수 있습니다.
        </p>
      )}
    </Sheet>
  )
}

export default InviteSheet
