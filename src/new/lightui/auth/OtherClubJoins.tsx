import { useMembership } from './membership.ts'
import { useManagedJoins } from './managedJoins.ts'
import './OtherClubJoins.css'

/**
 * 내가 운영하는 **다른** 동아리에 기다리는 참여 신청.
 *
 * 「들어온 신청」 은 지금 보고 있는 동아리 것만 보여 줍니다. 신청한 사람은
 * 「기다리는 중」 인데 받는 사람은 온 줄을 몰랐습니다.
 *
 * 누르면 그 동아리로 바꿉니다. 화면은 그대로라 바로 그 신청이 보입니다.
 */
const OtherClubJoins = () => {
  const { membership, switchMembership } = useMembership()
  const waiting = useManagedJoins()

  const activeId = membership?.clubId ?? ''
  const clubs = new Map<string, { clubName: string; count: number }>()
  for (const w of waiting) {
    if (w.clubId === activeId) continue
    const seen = clubs.get(w.clubId)
    clubs.set(w.clubId, { clubName: w.clubName, count: (seen?.count ?? 0) + 1 })
  }
  if (clubs.size === 0) return null

  return (
    <div className="ocj">
      {[...clubs].map(([clubId, c]) => (
        <button
          key={clubId}
          type="button"
          className="ocj__row"
          onClick={() => switchMembership(clubId)}
        >
          <span className="ocj__main">
            <span className="ocj__title">
              {c.clubName}에 기다리는 참여 신청 {c.count}건
            </span>
            <span className="ocj__sub">누르시면 {c.clubName} 화면으로 바뀌고 신청이 표시됩니다</span>
          </span>
          <span className="ocj__go">보기</span>
        </button>
      ))}
    </div>
  )
}

export default OtherClubJoins
