import { useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import Phone from '../components/Phone.tsx'
import MoreMenu from '../components/MoreMenu.tsx'
import TabBar from '../components/TabBar.tsx'
import TopBar from '../components/TopBar.tsx'
import SectionHeader from '../components/SectionHeader.tsx'
import ListRow from '../components/ListRow.tsx'
import Button from '../components/Button.tsx'
import { P } from '../paths.ts'
import { useNoticeFeed, type Notice } from '../notifications/feed.ts'
import { switchMembership } from '../auth/membership.ts'
import { notifications as n } from '../../mocks/bandyLight.ts'
import { DEMO } from '../demo.ts'
import './S8Notifications.css'

/**
 * S8 알림 — Figma 211:2
 *
 * 하단 탭에서 내렸습니다. 홈의 종 아이콘으로 들어오고, 안 읽은 알림이 있으면
 * 그 아이콘에 개수가 붙습니다. 무엇을 받을지 고르는 토글은 마이의
 * 「알림 수신 설정」 으로 옮겼습니다 — 받은 알림을 보는 자리와 설정을
 * 고치는 자리가 한 화면에 섞여 있었습니다.
 *
 * 목록을 어디서 만드는지는 `notifications/feed.ts` 에 있습니다.
 */
const S8Notifications = () => {
  const navigate = useNavigate()
  const feed = useNoticeFeed()
  const { today, week } = feed
  const nothing = today.length === 0 && week.length === 0

  /** 다른 동아리 일이면 그 동아리로 바꾼 뒤에 갑니다 */
  const open = (item: Notice) => {
    if (item.clubId) switchMembership(item.clubId)
    if (item.to) navigate(item.to)
  }

  /*
    이 화면을 나가면 읽은 것으로 칩니다. 들어오자마자 읽음으로 바꾸면
    무엇이 새 소식인지 보기도 전에 점이 사라집니다.
  */
  const leave = useRef(() => {})
  useEffect(() => {
    leave.current = () => feed.markRead(feed.unreadKeys)
  })
  useEffect(() => {
    // 앱을 닫거나 새로 고쳐서 나가는 때도 같습니다
    const go = () => leave.current()
    window.addEventListener('pagehide', go)
    return () => {
      window.removeEventListener('pagehide', go)
      go()
    }
  }, [])

  return (
    <Phone>
      <TopBar
        title="알림"
        fallback={P.home}
        right={
          <MoreMenu
            items={[
              { label: '모두 읽음으로', onSelect: () => feed.markRead(feed.unreadKeys) },
              { label: '알림 수신 설정', to: P.notifySettings },
            ]}
          />
        }
      />
      <div className="lui-body">
        <div className="s8">
          <div className="s8__gap-14" />
          {nothing ? (
            <div className="lui-card s8-empty">
              <p className="s8-empty__title">{n.empty.all}</p>
              <p className="s8-empty__body">{n.empty.allBody}</p>
              <Button variant="ghost" onClick={() => navigate(P.home)}>
                공연 둘러보기
              </Button>
            </div>
          ) : (
            <>
              <SectionHeader title="새 소식" />
              <div className="lui-card s8__list">
                {today.length === 0 && <p className="s8-empty__line">{n.empty.today}</p>}
                {today.map((item) => (
                  <ListRow
                    key={item.key}
                    avatar={item.initial}
                    title={item.title}
                    sub={item.sub}
                    slot={item.unread ? <span className="lui-unread" /> : undefined}
                    chevron={!item.unread}
                    onClick={() => open(item)}
                  />
                ))}
              </div>

              {week.length > 0 && (
                <>
                  <div className="s8__gap-26" />
                  <SectionHeader title={DEMO ? '이번 주' : '지난 알림'} />
                  <div className="lui-card s8__list">
                    {week.map((item) => (
                      <ListRow
                        key={item.key}
                        avatar={item.initial}
                        title={item.title}
                        sub={item.sub}
                        slot={item.unread ? <span className="lui-unread" /> : undefined}
                        chevron={!item.unread}
                        onClick={() => open(item)}
                      />
                    ))}
                  </div>
                </>
              )}
            </>
          )}
          <div className="s8__gap-26" />
        </div>
      </div>
      <TabBar active="home" />
    </Phone>
  )
}

export default S8Notifications
