import { useEffect, useState } from 'react'
import Sheet from './Sheet.tsx'
import Icon from './Icon.tsx'
import { copyLink } from '../share/share.ts'
import kakaoIcon from '../assets/map-app-kakao.webp'
import naverIcon from '../assets/map-app-naver.webp'
import googleIcon from '../assets/map-app-google.webp'
import type { VenuePlace } from '../../mocks/bandyLight.ts'

/**
 * 「공연장 길찾기」 — 앱 안의 지도 탭으로 보내지 않고 팝업을 엽니다.
 *
 * 지도 탭은 공연을 둘러보는 곳이지 길을 알려 주는 곳이 아닙니다. 길은 쓰던 지도 앱이
 * 제일 잘 안내하니, 여기서는 어디로 넘길지만 고르게 합니다.
 *
 * 주소 복사가 막히는 브라우저(권한·사생활 보호 모드)가 있어서, 실패하면 주소를
 * 그대로 드러내 길게 눌러 복사할 수 있게 둡니다.
 */

interface App {
  key: string
  label: string
  icon: string
  href: (v: VenuePlace) => string
}

/**
 * 좌표를 아는 공연장인가. 모르면 0 으로 옵니다.
 *
 * 전에는 모르는 자리에 서울시청 좌표가 들어와서, 카카오맵과 구글 지도가
 * 어느 공연이든 시청 앞으로 길을 냈습니다. 모르면 주소로 찾게 넘깁니다.
 */
const located = (v: VenuePlace) => v.lat !== 0 && v.lng !== 0

/**
 * 이름과 주소가 함께 맞는 장소를 찾아 둔 공연장인가(`venuePlaceId`).
 *
 * 주소만 넘기면 지도 앱이 건물이나 길 위에 핀을 꽂고 「도로명 주소」 로 보여 줍니다.
 * 장소를 찾아 둔 곳은 그 가게가 뜨도록, 카카오맵은 장소 번호로, 네이버 지도는
 * 「등록된 이름 + 시 · 구」 로 찾게 넘깁니다.
 */
const placed = (v: VenuePlace) => Boolean(v.placeId)
const district = (v: VenuePlace) => v.address.split(' ').slice(0, 2).join(' ')

const APPS: App[] = [
  {
    key: 'kakao',
    label: '카카오맵',
    icon: kakaoIcon,
    href: (v) =>
      placed(v)
        ? `https://map.kakao.com/link/to/${v.placeId}`
        : located(v)
          ? `https://map.kakao.com/link/to/${encodeURIComponent(v.name)},${v.lat},${v.lng}`
          : `https://map.kakao.com/link/search/${encodeURIComponent(v.address || v.name)}`,
  },
  {
    key: 'naver',
    label: '네이버 지도',
    icon: naverIcon,
    href: (v) =>
      `https://map.naver.com/p/search/${encodeURIComponent(placed(v) ? `${v.placeName || v.name} ${district(v)}`.trim() : v.address || v.name)}`,
  },
  {
    key: 'google',
    label: '구글 지도',
    icon: googleIcon,
    href: (v) =>
      located(v)
        ? `https://www.google.com/maps/dir/?api=1&destination=${v.lat},${v.lng}`
        : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(v.address || v.name)}`,
  },
]

const DirectionsSheet = ({
  venue,
  open,
  onClose,
}: {
  venue: VenuePlace
  open: boolean
  onClose: () => void
}) => {
  const [copied, setCopied] = useState(false)
  const [copyFailed, setCopyFailed] = useState(false)

  // 다시 열면 지난번 결과는 지웁니다
  useEffect(() => {
    if (!open) {
      setCopied(false)
      setCopyFailed(false)
    }
  }, [open])

  const copy = async () => {
    const result = await copyLink(venue.address)
    if (result === 'copied') {
      setCopied(true)
      setCopyFailed(false)
    } else {
      setCopyFailed(true)
    }
  }

  return (
    <Sheet open={open} title="공연장 길찾기" onClose={onClose} popup>
      <div className="lui-dirs">
        <p className="lui-dirs__name">{venue.name}</p>
        <p className="lui-dirs__addr">{venue.address}</p>

        <div className="lui-dirs__apps">
          {APPS.map((app) => (
            <a
              key={app.key}
              className="lui-dirs__app"
              href={app.href(venue)}
              target="_blank"
              rel="noopener noreferrer"
              onClick={onClose}
            >
              <img className="lui-dirs__tile" src={app.icon} alt="" />
              <span className="lui-dirs__label">{app.label}</span>
            </a>
          ))}

          <button type="button" className="lui-dirs__app" onClick={copy}>
            <span className="lui-dirs__tile">
              <Icon name={copied ? 'check' : 'share-link'} size={24} />
            </span>
            <span className="lui-dirs__label" aria-live="polite">
              {copied ? '복사됨' : '주소 복사'}
            </span>
          </button>
        </div>

        {/* 클립보드가 막혔을 때 — 직접 긁어 갈 수 있게 */}
        {copyFailed && (
          <p className="lui-dirs__fallback">
            <span className="lui-dirs__pick">{venue.address}</span>
            길게 눌러 복사해 주세요.
          </p>
        )}
      </div>
    </Sheet>
  )
}

export default DirectionsSheet
