import { useEffect, useRef } from 'react'

interface Watcher {
  onclose: (() => void) | null
  destroy: () => void
}

/**
 * 위에 뜬 것을 Esc 와 안드로이드 뒤로가기로 닫습니다.
 *
 * shortcut: CloseWatcher 가 있는 브라우저(안드로이드 크롬 계열)에서만 뒤로가기가 시트를
 * 닫습니다. 없는 곳에서는 뒤로가기가 화면을 나갑니다 — 카카오톡 안에서도 필요해지면 바꿉니다
 */
export function useDismiss(open: boolean, onClose: () => void) {
  const close = useRef(onClose)
  useEffect(() => {
    close.current = onClose
  })
  useEffect(() => {
    if (!open) return
    const Native = (window as { CloseWatcher?: new () => Watcher }).CloseWatcher
    if (Native) {
      const watcher = new Native()
      watcher.onclose = () => close.current()
      return () => watcher.destroy()
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close.current()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])
}
