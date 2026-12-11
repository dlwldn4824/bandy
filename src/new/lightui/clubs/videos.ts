import { useEffect, useState } from 'react'
import { useMembership } from '../auth/membership.ts'

/**
 * 우리 동아리의 유튜브 영상 — 운영진이 고른 것과 채널에서 받아 온 것.
 *
 * 쓰는 자리는 공연 만들기입니다. 동아리 대부분은 포스터 파일을 안 들고
 * 있는데 공연 영상은 유튜브에 쌓여 있습니다. 그 영상의 썸네일을 포스터로
 * 쓰면, 포스터 없는 공연이 글자 줄로만 남지 않습니다.
 *
 * **저절로 붙이지는 않습니다.** 어느 영상이 어느 공연의 것인지는 날짜로도
 * 제목으로도 알 수 없어서, 자동으로 붙이면 엉뚱한 공연에 엉뚱한 그림이
 * 걸립니다. 운영진이 고릅니다.
 */
export interface ClubVideo {
  id: string
  title?: string
}

/** 썸네일 주소는 영상 id 로 짓습니다 — 서버의 포스터 검사가 이 모양만 받습니다 */
export function thumbOf(id: string, size: 'mq' | 'hq' = 'hq'): string {
  return `https://i.ytimg.com/vi/${id}/${size}default.jpg`
}

interface ServerClub {
  videos?: ClubVideo[]
  channelVideos?: ClubVideo[]
}

export function useClubVideos(): { videos: ClubVideo[]; loading: boolean } {
  const { membership } = useMembership()
  const clubId = membership?.kind === 'club' ? membership.clubId : ''
  const [videos, setVideos] = useState<ClubVideo[]>([])
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (!clubId) {
      setVideos([])
      return
    }
    let alive = true
    setLoading(true)
    void (async () => {
      try {
        const res = await fetch('/api/clubs', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'get', clubId }),
        })
        // API 가 없으면 SPA 폴백이 HTML 을 돌려줍니다 — 파싱이 터집니다
        const data = JSON.parse(await res.text()) as { ok?: boolean; club?: ServerClub }
        if (!alive) return
        if (!data.ok || !data.club) {
          setVideos([])
          return
        }
        // 고른 것이 앞, 받아 온 것이 뒤. 겹치는 것은 한 번만
        const picked = Array.isArray(data.club.videos) ? data.club.videos : []
        const seen = new Set(picked.map((v) => v.id))
        const recent = (Array.isArray(data.club.channelVideos) ? data.club.channelVideos : []).filter(
          (v) => v.id && !seen.has(v.id),
        )
        setVideos([...picked, ...recent].slice(0, 12))
      } catch {
        // 못 받아 와도 포스터를 올리는 길은 그대로 있습니다
        if (alive) setVideos([])
      }
      if (alive) setLoading(false)
    })()
    return () => {
      alive = false
    }
  }, [clubId])

  return { videos, loading }
}
