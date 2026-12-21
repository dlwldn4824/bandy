import Button from '../components/Button.tsx'
import Sheet from '../components/Sheet.tsx'
import { getSession } from '../auth/kakao.ts'

/**
 * 부원 가입 신청을 보내기 전에 한 번 묻습니다.
 *
 * 버튼을 누르면 가입 화면이 열리는 줄 알았는데 바로 신청이 가서 놀랐다는
 * 말이 있었습니다(2026-12-21). 무엇이 누구에게 가는지 보고 보냅니다.
 */
const JoinAskSheet = ({
  clubName,
  onClose,
  onSend,
}: {
  /** 비어 있으면 닫힌 상태 */
  clubName: string
  onClose: () => void
  onSend: () => void
}) => {
  const me = getSession()
  return (
    <Sheet open={clubName !== ''} title={`${clubName}에 부원 가입을 신청할까요?`} onClose={onClose} popup>
      <p className="lui-menu__note">
        동아리 운영진에게 실명({me?.realName})과 닉네임({me?.nickname})이 전달됩니다. 운영진이 승인하면 부원이 됩니다.
      </p>
      <Button block onClick={onSend}>
        신청 보내기
      </Button>
    </Sheet>
  )
}

export default JoinAskSheet
