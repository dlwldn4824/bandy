import { useEffect, useState } from 'react'
import Sheet from '../components/Sheet.tsx'
import Button from '../components/Button.tsx'
import Icon from '../components/Icon.tsx'
import './AddToHome.css'

/**
 * 홈 화면에 추가 — 휴대폰 바탕에 밴디 아이콘을 두고 앱처럼 엽니다.
 *
 * 밴디는 앱 장터에 올린 앱이 아니라 웹입니다. 그래도 홈 화면에 추가하면 주소창
 * 없이 열리고 아이콘도 생깁니다(`manifest.webmanifest`).
 *
 * 누르면 바로 깔리는 것은 **안드로이드 크롬**뿐입니다 — 브라우저가 설치를 물어볼
 * 준비가 됐을 때 알려 주는 것(`beforeinstallprompt`)을 받아 뒀다가 씁니다.
 * **아이폰은 웹이 대신 눌러 줄 수 없습니다.** 공유 버튼에서 사람이 직접 골라야
 * 해서, 어디를 누르는지 차례로 알려 줍니다. 카카오톡 · 인스타그램 안에서 연
 * 화면에는 그 메뉴 자체가 없어서 먼저 Safari 로 열어야 합니다.
 */

interface InstallEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

// 이 신호는 화면이 뜨기 전에 한 번 옵니다 — 마이 화면을 열 때는 이미 지나가 있어서
// 여기서 받아 둡니다.
let ready: InstallEvent | null = null
const waiters = new Set<() => void>()
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault()
    ready = e as InstallEvent
    waiters.forEach((fn) => fn())
  })
  window.addEventListener('appinstalled', () => {
    ready = null
    waiters.forEach((fn) => fn())
  })
}

type Where = 'inapp' | 'ios-safari' | 'ios-other' | 'android' | 'desktop'

function where(): Where {
  const ua = navigator.userAgent
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)
  if (/KAKAOTALK|Instagram|NAVER\(inapp|FBAN|FBAV|Line\//i.test(ua)) return 'inapp'
  if (ios) return /CriOS|FxiOS|EdgiOS|Whale/.test(ua) ? 'ios-other' : 'ios-safari'
  if (/Android/.test(ua)) return 'android'
  return 'desktop'
}

/** 이미 홈 화면에서 연 것인가 */
function standalone(): boolean {
  return (
    window.matchMedia?.('(display-mode: standalone)').matches === true ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  )
}

const STEPS: Record<Where, { lead: string; steps: string[] }> = {
  inapp: {
    lead: '카카오톡 · 인스타그램 안에서 연 화면에서는 홈 화면에 추가할 수 없습니다. 먼저 Safari(아이폰)나 Chrome(안드로이드)으로 열어 주세요.',
    steps: [
      '화면 구석의 ⋯ (또는 공유) 버튼을 누릅니다',
      '「Safari로 열기」 또는 「다른 브라우저로 열기」 를 고릅니다',
      '열린 화면의 마이에서 「홈 화면에 추가」 를 다시 누릅니다',
    ],
  },
  'ios-safari': {
    lead: '아이폰은 Safari 의 공유 버튼에서 직접 추가합니다.',
    steps: [
      'Safari 의 공유 버튼(네모에서 화살표가 올라가는 모양)을 누릅니다',
      '목록을 내려 「홈 화면에 추가」 를 고릅니다',
      '오른쪽 위 「추가」 를 누르면 홈 화면에 밴디 아이콘이 생깁니다',
    ],
  },
  'ios-other': {
    lead: '아이폰은 공유 버튼에서 직접 추가합니다.',
    steps: [
      '주소창 옆의 공유 버튼(네모에서 화살표가 올라가는 모양)을 누릅니다',
      '목록을 내려 「홈 화면에 추가」 를 고릅니다',
      '보이지 않으면 같은 주소를 Safari 로 열어 추가해 주세요',
    ],
  },
  android: {
    lead: '브라우저 메뉴에서 추가합니다.',
    steps: [
      '오른쪽 위 ⋮ 메뉴를 누릅니다',
      '「홈 화면에 추가」 또는 「앱 설치」 를 고릅니다',
      '「추가」 를 누르면 홈 화면에 밴디 아이콘이 생깁니다',
    ],
  },
  desktop: {
    lead: '휴대폰에서 hibandy.com 을 여신 뒤 마이에서 이 버튼을 누르시면 홈 화면에 추가하실 수 있습니다.',
    steps: [],
  },
}

const AddToHome = () => {
  const [, tick] = useState(0)
  const [open, setOpen] = useState(false)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    const fn = () => tick((n) => n + 1)
    waiters.add(fn)
    return () => {
      waiters.delete(fn)
    }
  }, [])

  // 이미 홈 화면에서 열었으면 보여 줄 것이 없습니다
  if (standalone()) return null

  const at = where()
  const guide = STEPS[at]

  const press = async () => {
    if (ready) {
      const ask = ready
      await ask.prompt()
      const choice = await ask.userChoice.catch(() => null)
      if (choice?.outcome === 'accepted') ready = null
      tick((n) => n + 1)
      return
    }
    setCopied(false)
    setOpen(true)
  }

  return (
    <>
      <button type="button" className="s14-menu-row" onClick={() => void press()}>
        <span className="s14-menu-row__title">홈 화면에 추가</span>
        <span className="s14-menu-row__value">앱처럼 바로 열기</span>
        <Icon name="chevron-right" size={18} className="s14-menu-row__chev" />
      </button>
      <Sheet open={open} title="홈 화면에 추가" onClose={() => setOpen(false)}>
        <p className="lui-menu__note">{guide.lead}</p>
        {guide.steps.length > 0 && (
          <ol className="a2h__steps">
            {guide.steps.map((step, i) => (
              <li key={step} className="a2h__step">
                <span className="a2h__num">{i + 1}</span>
                <span>{step}</span>
              </li>
            ))}
          </ol>
        )}
        {(at === 'inapp' || at === 'desktop') && (
          <Button
            block
            variant="ghost"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText('https://www.hibandy.com/ui')
                setCopied(true)
              } catch {
                setCopied(false)
              }
            }}
          >
            {copied ? '주소를 복사했습니다' : '주소 복사 · hibandy.com/ui'}
          </Button>
        )}
      </Sheet>
    </>
  )
}

export default AddToHome
