import { useEffect, useState } from 'react'
import Sheet from '../components/Sheet.tsx'
import Icon from '../components/Icon.tsx'
import { canShareHere, copyLink, shareBySms, shareHere } from '../share/share.ts'
import type { ClubRole } from '../auth/membership.ts'
import { inviteLink, inviteText, useInviteRole } from './invite.ts'
import './InviteSheet.css'

/**
 * 부원·운영진 초대 시트.
 *
 * 「마이 > 내 동아리의 참여 코드를 올려 주세요」 로 사람을 다른 화면에 보내지
 * 않습니다. 부르려고 들어온 자리에서 코드를 보여 주고, 복사·문자·공유까지
 * 거기서 끝냅니다. 운영진이 「부원을 부르자」 고 생각하는 자리 — 부원 화면,
 * 공연 관리, 들어온 신청, 동아리 공유 — 어디서나 이 시트가 열립니다.
 *
 * 맨 위에서 고르는 것은 **누구로 부를까**입니다. 그냥 글자가 바뀌는 게 아니라,
 * 운영진으로 부르면 서버에 받을 자리를 잡아 둡니다 (`invite`). 그래서 신청이
 * 오면 승인 화면이 운영진을 기본으로 골라 둡니다 — 받고 나서 부원 화면에서
 * 한 번 더 올리는 두 걸음이 없어집니다.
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
  /** 참여 코드 — 동아리에 하나입니다 (소속에 들어 있습니다) */
  code: string
  /**
   * 열면서 미리 골라 두는 역할.
   *
   * 「운영진 부르기」 로 들어온 자리에서는 운영진이 눌린 채로 열려야 합니다 —
   * 그 버튼을 누른 사람은 이미 무엇을 할지 정했습니다.
   */
  defaultRole?: ClubRole
  open: boolean
  onClose: () => void
}) => {
  const { role, setRole } = useInviteRole(clubId)
  const [toast, setToast] = useState<string | null>(null)

  useEffect(() => {
    if (!open || !defaultRole || defaultRole === role) return
    void setRole(defaultRole)
    // 열 때 한 번만 맞춥니다. role 을 보고 다시 돌면 사람이 고른 것을 되돌립니다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, defaultRole])

  const say = (text: string) => {
    setToast(text)
    window.setTimeout(() => setToast(null), 2200)
  }

  const asManager = role === 'manager'
  const link = inviteLink()
  const text = inviteText(clubName, code, role)

  const pick = async (next: 'manager' | 'member') => {
    if (next === role) return
    const r = await setRole(next)
    if (r === 'manager_limit') return say('운영진 자리가 꽉 찼어요. 한 명을 부원으로 내린 뒤에 불러 주세요')
    if (r === 'failed') return say('지금은 바꾸지 못했어요. 잠시 뒤에 다시 눌러 주세요')
  }

  return (
    <Sheet open={open} title="부원 부르기" onClose={onClose}>
      <p className="inv__who">
        {clubName}
        <span className="inv__when">코드를 받은 사람이 신청하면 「들어온 신청」 에 뜹니다</span>
      </p>

      {/* 받고 나서 올리는 것과, 부를 때 정해 두는 것은 다릅니다.
          집행부를 넘길 때는 부르는 자리에서 이미 정해져 있어야 합니다 */}
      <div className="inv__roles">
        <button
          type="button"
          className={`inv-role${asManager ? '' : ' inv-role--on'}`}
          aria-pressed={!asManager}
          onClick={() => void pick('member')}
        >
          <b>부원으로</b>
          <span>공연과 부원 목록을 봅니다</span>
        </button>
        <button
          type="button"
          className={`inv-role${asManager ? ' inv-role--on' : ''}`}
          aria-pressed={asManager}
          onClick={() => void pick('manager')}
        >
          <b>운영진으로</b>
          <span>공연을 올리고 정산까지 합니다</span>
        </button>
      </div>

      <p className="lui-menu__note">
        {asManager
          ? '신청이 오면 운영진으로 받습니다. 「들어온 신청」 에서 받을 때 다시 고를 수 있어요.'
          : '받아 주면 부원이 됩니다. 나중에 부원 화면에서 운영진으로 올릴 수 있어요.'}
      </p>

      {/* 코드가 주인공입니다 — 눌러서 복사하고, 눈으로도 불러 줄 수 있게 */}
      <button
        type="button"
        className="inv__code"
        onClick={async () => {
          const r = await copyLink(code)
          say(r === 'copied' ? '참여 코드를 복사했어요' : '복사가 막혀 있어요. 코드를 길게 눌러 복사해 주세요')
        }}
      >
        <span className="inv__code-value">{code}</span>
        <span className="inv__code-copy">복사</span>
      </button>

      {/* 떠 있는 말풍선은 아래 아이콘을 가립니다 — 자리를 차지하게 둡니다 */}
      {toast && <p className="inv__said">{toast}</p>}

      {/* 규칙 5 — 56px 원형 아이콘 버튼 + 아래 라벨 */}
      <div className="lui-share inv__ways">
        {canShareHere() && (
          <button
            type="button"
            className="lui-share__item"
            onClick={async () => {
              const r = await shareHere(`${clubName} 초대`, text, link)
              if (r === 'failed') say('공유를 열지 못했어요')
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
                ? '초대 글을 복사했어요. 단톡에 붙여 주세요'
                : '복사가 막혀 있어요. 코드를 불러 주셔도 됩니다',
            )
          }}
        >
          <span className="lui-share__circle">
            <Icon name="share-link" size={22} />
          </span>
          <span className="lui-share__label">초대 글</span>
        </button>
      </div>

      {!canShareHere() && (
        <p className="inv__note">
          카카오톡으로 보내려면 「초대 글」 을 복사해 붙여 넣어 주세요. 휴대폰에서는 「공유」 가
          떠서 카카오톡을 바로 고를 수 있어요.
        </p>
      )}
    </Sheet>
  )
}

export default InviteSheet
