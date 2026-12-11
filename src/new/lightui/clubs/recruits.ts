import { useCallback, useEffect, useState } from 'react'
import { callRecruits, NoServerError } from '../auth/bandyApi.ts'
import { getMembership } from '../auth/membership.ts'

/**
 * 모집 글 — 「함께 공연할 팀 2팀 구해요」.
 *
 * S5 의 「올리기」 가 적은 글을 **지우고** 나갔습니다. 임시 저장을
 * 지우고 동아리 목록으로 보내는 게 전부였습니다. 그래서 「임시 저장」 이
 * 「올리기」 보다 안전한 버튼이었고, 공연장·팀 수·소개까지 적은 사람이
 * 잃는 것이 전부였습니다.
 *
 * 받는 쪽(S25 「팀 구해요」)도 비어 있었습니다. 적어 둔 값을 그리다가
 * 치웠기 때문입니다. 이제 둘이 같은 것을 봅니다.
 *
 * 기기에 베껴 두지 않습니다. 공연(`shows/myShows.ts`)은 들어오자마자
 * 그릴 것이 있어야 해서 베껴 두지만, 모집 글은 남이 올린 것이 섞인
 * 목록이라 묵은 값을 그려 두면 이미 다 모인 글에 제안을 보냅니다.
 */

export interface RecruitPost {
  id: string
  clubId: string
  clubName: string
  university: string
  title: string
  /** 「2026. 03 중 (협의 가능)」 — 아직 날이 안 잡혀서 글입니다 */
  when: string
  venueKind: 'bandy' | 'own'
  venueName: string
  need: number
  joined: number
  /** 몇 팀이 더 필요한가 */
  short: number
  feePerTeam: number
  about: string
  status: 'open' | 'closed'
  createdAt: number
  updatedAt: number
}

export interface RecruitDraft {
  title: string
  when: string
  venueKind: 'bandy' | 'own'
  venueName: string
  need: number
  joined: number
  about: string
}

/** 올리거나 고칩니다. `id` 를 주면 고치기입니다 */
export async function saveRecruit(draft: RecruitDraft, id?: string): Promise<RecruitPost> {
  const m = getMembership()
  const clubId = m?.clubId ?? ''
  if (!clubId) throw new Error('no_club')

  const data = await callRecruits<{ post?: RecruitPost }>('upsert', {
    clubId,
    clubName: m?.clubName ?? '',
    recruitId: id,
    title: draft.title,
    when: draft.when,
    venueKind: draft.venueKind,
    venueName: draft.venueName,
    need: draft.need,
    joined: draft.joined,
    about: draft.about,
  })
  if (!data.post) throw new Error('no_post')
  return data.post
}

/** 팀이 다 모였거나 공연이 엎어졌을 때. `open` 으로 되돌릴 수 있습니다 */
export async function setRecruitOpen(id: string, open: boolean): Promise<RecruitPost | null> {
  const clubId = getMembership()?.clubId ?? ''
  if (!clubId) return null
  const data = await callRecruits<{ post?: RecruitPost }>('close', {
    clubId,
    recruitId: id,
    open,
  })
  return data.post ?? null
}

export async function deleteRecruit(id: string) {
  const clubId = getMembership()?.clubId ?? ''
  if (!clubId) return
  await callRecruits('delete', { clubId, recruitId: id })
}

/**
 * 올라와 있는 모집 글.
 *
 * 서버에 못 닿았을 때와 글이 없을 때를 가립니다. 둘을 같은 「없어요」 로
 * 보여 주면, 서버가 쉬는 동안 사람은 아무도 안 모집하는 줄 알고 자기
 * 글도 안 올립니다.
 */
export function useRecruitPosts() {
  const [posts, setPosts] = useState<RecruitPost[] | null>(null)
  const [offline, setOffline] = useState(false)

  const reload = useCallback(async () => {
    try {
      const data = await callRecruits<{ posts?: RecruitPost[] }>('list')
      setPosts(data.posts ?? [])
      setOffline(false)
    } catch (e) {
      setPosts([])
      setOffline(e instanceof NoServerError)
    }
  }, [])

  useEffect(() => {
    void reload()
  }, [reload])

  return { posts, offline, loading: posts === null, reload }
}

/** 우리 동아리가 올린 글 — 닫힌 것까지 */
export function useMyRecruitPosts() {
  const [posts, setPosts] = useState<RecruitPost[] | null>(null)
  const clubId = getMembership()?.clubId ?? ''

  const reload = useCallback(async () => {
    if (!clubId) {
      setPosts([])
      return
    }
    try {
      const data = await callRecruits<{ posts?: RecruitPost[] }>('mine', { clubId })
      setPosts(data.posts ?? [])
    } catch {
      setPosts([])
    }
  }, [clubId])

  useEffect(() => {
    void reload()
  }, [reload])

  return { posts: posts ?? [], loading: posts === null, reload }
}
