import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Sheet from '../components/Sheet.tsx'
import Button from '../components/Button.tsx'
import Icon from '../components/Icon.tsx'
import { P } from '../paths.ts'
import { NoServerError } from '../auth/bandyApi.ts'
import {
  REASONS,
  blockUser,
  canReport,
  hasReported,
  submitReport,
  useBlocked,
  type ReportKind,
} from './report.ts'
import './ReportMenu.css'

/**
 * 신고 · 차단 버튼.
 *
 * 이용자가 쓴 글 옆에는 어디든 이게 붙어 있어야 합니다. 글마다 다른 모양으로
 * 만들면 빠뜨리는 자리가 생겨서, 한 컴포넌트로 두고 가져다 씁니다.
 *
 * 차단을 신고와 같은 시트에 둔 이유는, 불쾌한 글을 본 사람이 원하는 건 보통
 * "신고" 가 아니라 "이 사람 안 보기" 이기 때문입니다. 두 걸음 걸리면 안 합니다.
 */

/** 받침에 따라 조사가 달라서 같이 적어 둡니다 — 「프로필을(를)」 처럼 보이지 않게 */
const KIND_LABEL: Record<ReportKind, string> = {
  message: '이 메시지를',
  guestbook: '이 방명록을',
  profile: '이 프로필을',
  club: '이 동아리를',
}

type Phase = 'menu' | 'reason' | 'done' | 'blocked' | 'needLogin'

const ReportMenu = ({
  targetId,
  targetName,
  kind,
  blockId,
  /** 글 옆에 붙을 때는 작게 */
  compact,
  /** 밖에서 열 때 — ⋯ 메뉴 안의 「신고하기」 처럼 버튼이 따로 있는 자리 */
  openedFromOutside,
  onOutsideClose,
}: {
  targetId: string
  targetName: string
  kind: ReportKind
  /**
   * 차단할 **사람**의 id. 신고는 글(`targetId`)에 하고 차단은 사람에게 합니다.
   *
   * 둘을 한 값으로 쓰고 있었습니다. 방명록에서는 `targetId` 가 글 id 라서
   * 「차단」 을 눌러도 글 id 가 차단 목록에 들어갔고, 목록은 글쓴이 id 로
   * 거르니 그 사람 글이 하나도 안 빠졌습니다. 차단했다고 하고 그대로
   * 보이는 것이었습니다.
   *
   * 안 주면 `targetId` 를 씁니다 (대화 상대·동아리처럼 둘이 같은 자리).
   */
  blockId?: string
  compact?: boolean
  openedFromOutside?: boolean
  onOutsideClose?: () => void
}) => {
  const navigate = useNavigate()
  const { isBlocked } = useBlocked()
  const [ownOpen, setOwnOpen] = useState(false)
  const controlled = openedFromOutside !== undefined
  const open = controlled ? openedFromOutside : ownOpen
  const setOpen = (v: boolean) => (controlled ? !v && onOutsideClose?.() : setOwnOpen(v))
  const [phase, setPhase] = useState<Phase>('menu')
  const [reason, setReason] = useState<string>('')
  const [detail, setDetail] = useState('')
  const [sending, setSending] = useState(false)
  const [failed, setFailed] = useState('')

  const who = blockId ?? targetId
  const already = isBlocked(who)
  // 이미 보낸 신고를 또 보내게 두면, 사람은 반응이 없다고 생각하고 같은
  // 것을 계속 누릅니다. 보냈다는 것을 먼저 말해 줍니다.
  const reportedBefore = hasReported(targetId)

  const close = () => {
    setOpen(false)
    setPhase('menu')
    setReason('')
    setDetail('')
    setFailed('')
  }

  const send = () => {
    setFailed('')
    setSending(true)
    void submitReport({ kind, targetId, targetName, reason, detail: detail.trim() || undefined })
      .then(() => setPhase('done'))
      .catch((e) => {
        if (e instanceof NoServerError) {
          setFailed('지금 서버에 닿지 않아 보내지 못했어요. 잠시 뒤에 다시 눌러 주세요.')
        } else {
          setFailed('신고를 보내지 못했어요. 잠시 뒤에 다시 눌러 주세요.')
        }
      })
      .finally(() => setSending(false))
  }

  return (
    <>
      {!controlled && (
        <button
          type="button"
          className={`reportbtn${compact ? ' reportbtn--compact' : ''}`}
          aria-label={`${targetName} 신고하거나 차단하기`}
          onClick={() => setOpen(true)}
        >
          <Icon name="more" size={compact ? 16 : 18} />
        </button>
      )}

      <Sheet open={open} title={phase === 'reason' ? '무엇이 문제인가요?' : targetName} onClose={close}>
        {phase === 'menu' && (
          <div className="reportmenu">
            <button
              type="button"
              className="reportmenu__row"
              onClick={() => setPhase(canReport() ? 'reason' : 'needLogin')}
            >
              <span className="reportmenu__title">
                {reportedBefore ? '한 번 더 신고하기' : '신고하기'}
              </span>
              <span className="reportmenu__sub">
                {reportedBefore
                  ? '이미 신고했어요. 또 보내면 운영자가 다시 봅니다'
                  : `${KIND_LABEL[kind]} 밴디 운영자가 봅니다`}
              </span>
            </button>
            {already ? (
              <div className="reportmenu__row reportmenu__row--flat">
                <span className="reportmenu__title">이미 차단한 사람이에요</span>
                <span className="reportmenu__sub">마이 &gt; 차단한 사람에서 풀 수 있어요</span>
              </div>
            ) : (
              <button
                type="button"
                className="reportmenu__row reportmenu__row--danger"
                onClick={() => {
                  blockUser(who, targetName)
                  setPhase('blocked')
                }}
              >
                <span className="reportmenu__title">차단하기</span>
                <span className="reportmenu__sub">
                  이 사람의 글과 프로필이 더는 보이지 않습니다
                </span>
              </button>
            )}
          </div>
        )}

        {phase === 'reason' && (
          <div className="reportmenu">
            <div className="reportmenu__reasons">
              {REASONS.map((r) => (
                <button
                  key={r}
                  type="button"
                  className={`reportmenu__reason${r === reason ? ' reportmenu__reason--on' : ''}`}
                  aria-pressed={r === reason}
                  onClick={() => setReason(r)}
                >
                  {r}
                </button>
              ))}
            </div>
            <textarea
              className="lui-input reportmenu__detail"
              placeholder="더 적을 것이 있으면 적어 주세요 (선택)"
              value={detail}
              onChange={(e) => setDetail(e.target.value)}
              maxLength={500}
            />
            {failed && <p className="reportmenu__failed">{failed}</p>}
            <Button block disabled={!reason || sending} onClick={send}>
              {sending ? '보내는 중…' : '신고 보내기'}
            </Button>
          </div>
        )}

        {/*
          「확인한 뒤 24시간 안에 조치합니다. 결과는 알림으로 알려
          드려요」 라고 적혀 있었습니다.

          24시간은 약관 제3조에 적어 둔 **운영자의 약속**이고 스토어가
          요구하는 것이라 그대로 둡니다 (`legal/content.ts`). 다만 그
          약속은 신고가 운영자에게 닿아야 뜻이 생깁니다 — 전에는
          기기에만 쌓였으니 아무도 지킬 수 없었습니다. 이제 닿습니다.

          「결과는 알림으로 알려 드려요」 는 걷어냈습니다. 신고 결과를
          알리는 길이 없습니다. 기다리게 해 놓고 안 오는 알림은 안
          알려 주는 것보다 나쁩니다.
        */}
        {phase === 'done' && (
          <div className="reportmenu">
            <p className="lui-menu__note">
              보냈습니다. 밴디 운영자가 보고 판단합니다. 결과를 따로 알려 드리지는 못하니, 지금
              안 보이게 하려면 아래에서 차단해 주세요.
            </p>
            <Button
              variant="ghost"
              block
              onClick={() => {
                blockUser(who, targetName)
                setPhase('blocked')
              }}
            >
              이 사람도 차단하기
            </Button>
            <div className="reportmenu__gap" />
            <Button block onClick={close}>
              확인
            </Button>
          </div>
        )}

        {/* 막혔으면 왜 막혔고 무엇을 하면 풀리는지 그 자리에서.
            차단은 로그인 없이도 되니 그 길은 열어 둡니다 */}
        {phase === 'needLogin' && (
          <div className="reportmenu">
            <p className="lui-menu__note">
              신고는 로그인한 뒤에 보낼 수 있어요. 누가 보낸 신고인지 알 수 없으면 운영자가
              판단할 수 없기 때문입니다. 지금 안 보이게만 하려면 차단은 로그인 없이도 됩니다.
            </p>
            <Button
              variant="ghost"
              block
              onClick={() => {
                blockUser(who, targetName)
                setPhase('blocked')
              }}
            >
              차단만 하기
            </Button>
            <div className="reportmenu__gap" />
            <Button block onClick={() => navigate(P.start())}>
              로그인하기
            </Button>
          </div>
        )}

        {phase === 'blocked' && (
          <div className="reportmenu">
            <p className="lui-menu__note">
              {targetName} 님을 차단했습니다. 이 사람의 글과 프로필이 보이지 않습니다. 마이 &gt;
              차단한 사람에서 언제든 풀 수 있어요.
            </p>
            <Button block onClick={close}>
              확인
            </Button>
          </div>
        )}
      </Sheet>
    </>
  )
}

export default ReportMenu
