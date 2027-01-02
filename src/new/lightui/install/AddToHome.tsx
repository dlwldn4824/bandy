import { useEffect, useState } from 'react'
import Sheet from '../components/Sheet.tsx'
import Button from '../components/Button.tsx'
import Icon from '../components/Icon.tsx'
import { copyText } from '../share/share.ts'
import { useRemembered } from '../local/remember.ts'
import '../auth/OtherClubJoins.css'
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

/**
 * 카카오톡 · 인스타그램 안에서 연 화면을 바깥 브라우저로 넘기는 주소.
 * 넘길 길이 없는 자리(아이폰의 인스타그램 등)는 null — 차례 안내만 보여 줍니다.
 */
function outside(): { href: string; label: string } | null {
  const ua = navigator.userAgent
  const url = window.location.href
  if (/KAKAOTALK/i.test(ua)) {
    const ios = /iPhone|iPad|iPod/.test(ua)
    return { href: `kakaotalk://web/openExternal?url=${encodeURIComponent(url)}`, label: ios ? 'Safari로 열기' : '브라우저로 열기' }
  }
  if (/Android/.test(ua)) {
    return { href: `intent://${url.replace(/^https?:\/\//, '')}#Intent;scheme=https;package=com.android.chrome;end`, label: 'Chrome으로 열기' }
  }
  return null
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
    lead: '카카오톡 · 인스타그램 안에서는 추가할 수 없습니다.\nSafari나 Chrome으로 먼저 열어 주세요.',
    steps: [
      '화면 구석의 ⋯ 버튼을 누릅니다',
      '「Safari로 열기」나 「다른 브라우저로 열기」를 고릅니다',
      '열린 화면의 마이에서 「홈 화면에 추가」를 누릅니다',
    ],
  },
  'ios-safari': {
    lead: '아이폰은 Safari 공유 버튼에서 추가합니다.',
    steps: [
      '공유 버튼(네모에 위쪽 화살표)을 누릅니다',
      '목록에서 「홈 화면에 추가」를 고릅니다',
      '오른쪽 위 「추가」를 누릅니다',
    ],
  },
  'ios-other': {
    lead: '아이폰은 공유 버튼에서 추가합니다.',
    steps: [
      '주소창 옆 공유 버튼(네모에 위쪽 화살표)을 누릅니다',
      '목록에서 「홈 화면에 추가」를 고릅니다',
      '안 보이면 Safari에서 열어 주세요',
    ],
  },
  android: {
    lead: '브라우저 메뉴에서 추가합니다.',
    steps: [
      '오른쪽 위 ⋮ 메뉴를 누릅니다',
      '「홈 화면에 추가」나 「앱 설치」를 고릅니다',
      '「추가」를 누릅니다',
    ],
  },
  desktop: {
    lead: '휴대폰에서 hibandy.com을 열고 마이의 「홈 화면에 추가」를 눌러 주세요.',
    steps: [],
  },
}

/**
 * `banner` 는 홈 맨 위에 두는 안내입니다 — 아직 홈 화면에 추가하지 않은 휴대폰에만
 * 보입니다. 마이까지 들어가야 보이던 줄이라 있는 줄 모르는 사람이 많았습니다.
 * 「나중에」 를 누르면 두 주 동안 다시 묻지 않습니다.
 *
 * `ticket` 은 티켓 화면의 안내입니다. 「추가하세요」 만으로는 아무도 누르지 않아서,
 * 얻는 것을 말합니다 — 티켓 화면에서는 공연 날 QR 을 바로 여는 것, 홈에서는 알림.
 *
 * `paid` 는 입금을 알린 뒤의 티켓 화면입니다(`PaidPushAsk`). 입금 확인 알림을 받으려면
 * 이 기기에서는 홈 화면에 추가해야 한다고 말합니다. 확인되면 사라지는 안내라 「나중에」 가
 * 없고, 다른 곳에서 미뤄 둔 것과 상관없이 보입니다.
 */
const AddToHome = ({ banner = false, ticket = false, paid = false, ops = false }: { banner?: boolean; ticket?: boolean; paid?: boolean; ops?: boolean }) => {
  const [, tick] = useState(0)
  const [later, setLater] = useRemembered<number>('addToHomeLater', 0)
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
  // 컴퓨터에서는 추가할 것이 없고, 미룬 사람에게는 두 주 뒤에 다시 보입니다
  if (banner && (at === 'desktop' || (!paid && Date.now() - later < 14 * 24 * 60 * 60 * 1000))) return null

  const out = at === 'inapp' ? outside() : null

  const press = async () => {
    if (ready) {
      const ask = ready
      await ask.prompt()
      const choice = await ask.userChoice.catch(() => null)
      if (choice?.outcome === 'accepted') ready = null
      tick((n) => n + 1)
      return
    }
    // 바깥 브라우저로 넘깁니다. 안 넘어가는 기기에서도 버튼이 먹통이 되지 않게 차례 안내를 같이 엽니다
    if (out) window.location.href = out.href
    setCopied(false)
    setOpen(true)
  }

  const cta = ready ? '추가하기' : (out?.label ?? (ticket ? '홈 화면에 추가' : '알림 받기'))
  // 어디를 누르는지는 버튼을 누르면 나오는 차례 안내가 말합니다. 여기서는 얻는 것만 말합니다
  const how =
    at === 'inapp'
      ? out
        ? `${out.label.replace(/ 열기$/, '')} 열어야 추가할 수 있습니다`
        : 'Safari나 Chrome으로 열어야 추가할 수 있습니다'
      : paid || ops
        ? '홈 화면에 추가하면 알림을 켤 수 있습니다'
      : ticket
        ? '홈 화면에 두면 아이콘 한 번으로 QR이 열립니다'
        : ready
          ? '한 번만 누르면 됩니다'
          : '추가하면 공연 알림을 받을 수 있습니다'

  return (
    <>
      {banner ? (
        <div className={ops ? 'ocj ocj--plain' : 'ocj'}>
          <div className="ocj__row a2h__banner">
            <div className="a2h__top">
              {/* 추가하면 홈 화면에 생기는 바로 그 아이콘 */}
              <img className="a2h__icon" src="/icon-192.png" alt="" width={44} height={44} />
              <span className="ocj__main">
                <span className="ocj__title">{ops ? '예매 · 입금 · 참여 신청 알림 받기' : paid ? '입금이 확인되면 알림 받기' : ticket ? '공연 날 이 티켓 바로 열기' : '홈 화면에 밴디 추가하기'}</span>
                <span className="ocj__sub">{how}</span>
              </span>
            </div>
            <div className="a2h__acts">
              {!paid && (
                <button type="button" className="ocj__go" onClick={() => setLater(Date.now())}>
                  나중에
                </button>
              )}
              <button type="button" className="ocj__go ocj__go--on a2h__do" onClick={() => void press()}>
                {cta}
              </button>
            </div>
          </div>
        </div>
      ) : (
        <button type="button" className="s14-menu-row" onClick={() => void press()}>
          <span className="s14-menu-row__title">홈 화면에 추가</span>
          <span className="s14-menu-row__value">앱처럼 바로 열기</span>
          <Icon name="chevron-right" size={18} className="s14-menu-row__chev" />
        </button>
      )}
      <Sheet open={open} title="홈 화면에 추가" onClose={() => setOpen(false)}>
        <div className="a2h__preview">
          <img className="a2h__icon" src="/icon-192.png" alt="" width={56} height={56} />
          <span className="a2h__name">밴디</span>
        </div>
        <p className="lui-menu__note a2h__note">{'아이콘을 누르면 티켓이 바로 열립니다.\n추가한 뒤 아이콘으로 열면 공연 알림을 켤 수 있습니다.'}</p>
        <p className="lui-menu__note a2h__note">{guide.lead}</p>
        {out && (
          <div className="a2h__out">
            <Button block onClick={() => (window.location.href = out.href)}>
              {out.label}
            </Button>
            <p className="lui-menu__note a2h__note">안 열리면 이렇게 해 주세요.</p>
          </div>
        )}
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
        {at === 'ios-safari' && (
          // 웹은 Safari 의 공유 버튼이 어디 있는지 알 수 없어 화면 아래쪽만 가리킵니다
          <p className="a2h__point">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 15V3M8 7l4-4 4 4M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1" />
            </svg>
            <span>{'공유 버튼은 화면 맨 아래 막대에 있습니다.\n안 보이면 ⋯ 를 먼저 눌러 주세요.'}</span>
            <span className="a2h__arrow" aria-hidden="true">↓</span>
          </p>
        )}
        {(at === 'inapp' || at === 'desktop') && (
          <Button
            block
            variant="ghost"
            onClick={async () => {
              setCopied(await copyText('https://www.hibandy.com/ui'))
            }}
          >
            {copied ? '주소를 복사했습니다' : '주소 복사'}
          </Button>
        )}
      </Sheet>
    </>
  )
}

export default AddToHome
