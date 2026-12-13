/**
 * 공연장 이름으로 네이버 지도를 엽니다 — 거기서 도로명 주소를 보고 옮겨 적습니다.
 *
 * 지도 안에서 고르는 검색(네이버 지도 API)은 키가 있어야 해서 아직 없습니다.
 * 키 없이 되는 만큼만: 새 창에서 검색 결과를 엽니다.
 */
export default function NaverFind({ query, className }: { query: string; className?: string }) {
  const q = query.trim()
  return (
    <a
      className={className ?? 'naver-find'}
      href={`https://map.naver.com/p/search/${encodeURIComponent(q || '공연장')}`}
      target="_blank"
      rel="noopener noreferrer"
      style={{ display: 'inline-block', marginTop: 8, fontSize: 12.5, color: 'var(--lui-ink)', textDecoration: 'underline', textUnderlineOffset: 3 }}
    >
      {q ? `네이버 지도에서 「${q}」 주소 찾기` : '네이버 지도에서 주소 찾기'}
    </a>
  )
}
