import { useEffect, useRef } from 'react'
import './PullToRefresh.css'

/**
 * 아래로 당겨서 새로고침 — 홈 화면에 추가한 아이폰 앱에서만 켭니다.
 *
 * 브라우저에는 이 동작이 원래 있습니다. 홈 화면에 추가한 아이폰 앱에는 없고
 * 주소창도 새로고침 버튼도 없어서, 화면을 다시 읽으려면 앱을 완전히 껐다
 * 켜야 했습니다. 안드로이드는 홈 화면 앱에서도 크롬이 직접 해 줍니다.
 *
 * 맨 위에서 아래로 끌 때만 봅니다. 시트 · 지도 · 가로로 넘기는 줄 · 적는 칸
 * 에서 시작한 손짓은 건드리지 않습니다. 화면이 따라 내려오는 것은 아이폰이
 * 원래 하는 일이라 막지 않고, 그 위에 표시만 얹습니다.
 */

/** 이만큼 당기면 놓았을 때 새로 읽습니다 */
const PULL_PX = 96

function needsOwnPull() {
  if (typeof window === 'undefined') return false
  const nav = navigator as Navigator & { standalone?: boolean }
  const alone =
    window.matchMedia?.('(display-mode: standalone)').matches === true || nav.standalone === true
  if (!alone) return false
  const ua = nav.userAgent
  // 아이패드는 맥이라고 말합니다 — 손가락을 받는 맥은 아이패드입니다
  return /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && nav.maxTouchPoints > 1)
}

/** 이 자리에서 시작한 손짓은 당기기로 치지 않습니다 */
const SKIP = '.lui-sheet, .lui-sheet__scrim, .lui-mapsheet, .lui-map, .lui-venuemap, [class*="map-canvas"], canvas, input, textarea, select'

/** 스스로 스크롤하는 상자 안에서 시작했는지 — 그 상자의 스크롤이 먼저입니다 */
function insideScroller(from: Element | null) {
  for (let el = from; el && el !== document.body; el = el.parentElement) {
    const style = getComputedStyle(el)
    const scrollsY = /(auto|scroll)/.test(style.overflowY) && el.scrollHeight > el.clientHeight + 1
    const scrollsX = /(auto|scroll)/.test(style.overflowX) && el.scrollWidth > el.clientWidth + 1
    if (scrollsY || scrollsX) return true
  }
  return false
}

const PullToRefresh = () => {
  const mark = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!needsOwnPull()) return
    let startX = 0
    let startY = 0
    let tracking = false
    let pulled = 0

    const show = (dy: number) => {
      const el = mark.current
      if (!el) return
      pulled = dy
      if (dy <= 8) {
        el.style.opacity = '0'
        el.style.transform = 'translate(-50%, -12px)'
        return
      }
      const ready = dy >= PULL_PX
      el.style.opacity = String(Math.min(1, dy / (PULL_PX * 0.6)))
      el.style.transform = `translate(-50%, ${Math.min(dy, PULL_PX) * 0.25}px)`
      el.textContent = ready ? '놓으면 새로고침' : '당겨서 새로고침'
      el.classList.toggle('lui-pull--ready', ready)
    }

    const onStart = (e: TouchEvent) => {
      tracking = false
      if (e.touches.length !== 1 || window.scrollY > 0) return
      const target = e.target instanceof Element ? e.target : null
      if (!target || target.closest(SKIP) || insideScroller(target)) return
      // 시트가 떠 있는 동안에는 뒤의 화면을 당기지 않습니다
      if (document.querySelector('.lui-sheet__scrim')) return
      startX = e.touches[0].clientX
      startY = e.touches[0].clientY
      tracking = true
    }
    const onMove = (e: TouchEvent) => {
      if (!tracking) return
      const dx = e.touches[0].clientX - startX
      const dy = e.touches[0].clientY - startY
      // 옆으로 넘기는 손짓이거나, 내려간 화면에서 올리는 중이면 그만 봅니다
      if (Math.abs(dx) > Math.abs(dy) || window.scrollY > 0) {
        tracking = false
        show(0)
        return
      }
      show(dy)
    }
    const onEnd = () => {
      if (!tracking) return
      tracking = false
      if (pulled >= PULL_PX) {
        const el = mark.current
        if (el) el.textContent = '새로 읽는 중…'
        window.location.reload()
        return
      }
      show(0)
    }

    document.addEventListener('touchstart', onStart, { passive: true })
    document.addEventListener('touchmove', onMove, { passive: true })
    document.addEventListener('touchend', onEnd, { passive: true })
    document.addEventListener('touchcancel', onEnd, { passive: true })
    return () => {
      document.removeEventListener('touchstart', onStart)
      document.removeEventListener('touchmove', onMove)
      document.removeEventListener('touchend', onEnd)
      document.removeEventListener('touchcancel', onEnd)
    }
  }, [])

  return <div ref={mark} className="lui-pull" aria-hidden />
}

export default PullToRefresh
