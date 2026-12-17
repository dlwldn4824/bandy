import { ReactNode } from 'react'
import Button from './Button.tsx'
import { useDismiss } from './useDismiss.ts'

/**
 * 아래에서 올라오는 시트.
 *
 * 닫는 길은 넷입니다 — 뒷배경 누르기, Esc, 안드로이드 뒤로가기, 시트 안의 닫기 버튼.
 * 손잡이(grip)는 장식이 아니라 「끌어내릴 수 있는 것」 이라는 표시입니다.
 *
 * `popup` 이면 아래가 아니라 화면 가운데에 뜹니다. 손잡이 대신 닫기 버튼이 붙습니다.
 */
const Sheet = ({
  open,
  title,
  onClose,
  popup,
  children,
}: {
  open: boolean
  title?: string
  onClose: () => void
  popup?: boolean
  children: ReactNode
}) => {
  useDismiss(open, onClose)

  if (!open) return null
  return (
    <div className={`lui-sheet__scrim${popup ? ' lui-sheet__scrim--popup' : ''}`} onClick={onClose} role="presentation">
      <div
        className="lui-sheet"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
      >
        {!popup && <div className="lui-sheet__grip" />}
        {title && <p className="lui-sheet__title">{title}</p>}
        {children}
        {popup && (
          <Button block variant="ghost" className="lui-sheet__close" onClick={onClose}>
            닫기
          </Button>
        )}
      </div>
    </div>
  )
}

export default Sheet
