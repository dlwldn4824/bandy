import { useEffect, useRef } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'

/**
 * 공연장 한 곳을 찍은 작은 지도.
 *
 * 공연 화면의 이 자리에는 그림으로 그린 지도가 있었습니다. 어느 공연을
 * 열어도 같은 그림이라, 지도처럼 보이지만 아무 데도 가리키지 않았습니다.
 * 좌표를 아는 공연에만 진짜 지도를 깔고, 모르면 이 칸을 통째로 뺍니다.
 *
 * 끌거나 확대하지 못하게 둡니다. 세로로 긴 화면 한가운데에 움직이는
 * 지도가 있으면 내려가려던 손가락이 지도에 걸립니다. 누르면 길찾기가
 * 열리고, 자세히 보는 것은 쓰던 지도 앱이 합니다.
 */
const VenueMap = ({
  lat,
  lng,
  label,
  onOpen,
}: {
  lat: number
  lng: number
  label: string
  onOpen: () => void
}) => {
  const boxRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!boxRef.current) return
    const map = L.map(boxRef.current, {
      center: [lat, lng],
      zoom: 16,
      zoomControl: false,
      attributionControl: true,
      dragging: false,
      touchZoom: false,
      scrollWheelZoom: false,
      doubleClickZoom: false,
      boxZoom: false,
      keyboard: false,
    })
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap',
    }).addTo(map)
    L.marker([lat, lng], {
      icon: L.divIcon({
        className: 'lui-map__pin-wrap',
        html: '<span class="lui-map__pin lui-map__pin--on"></span>',
        iconSize: [30, 30],
        iconAnchor: [15, 15],
      }),
      interactive: false,
    }).addTo(map)

    // 칸 크기가 늦게 잡히면 타일이 왼쪽 위에만 깔립니다
    const ro = new ResizeObserver(() => map.invalidateSize())
    ro.observe(boxRef.current)
    return () => {
      ro.disconnect()
      map.remove()
    }
  }, [lat, lng])

  return (
    <button type="button" className="lui-venuemap" onClick={onOpen} aria-label={`${label} 길찾기 열기`}>
      <div ref={boxRef} className="lui-map lui-venuemap__map" />
    </button>
  )
}

export default VenueMap
