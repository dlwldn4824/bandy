import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Phone from '../components/Phone.tsx'
import MoreMenu from '../components/MoreMenu.tsx'
import TabBar from '../components/TabBar.tsx'
import TopBar from '../components/TopBar.tsx'
import SectionHeader from '../components/SectionHeader.tsx'
import ListRow from '../components/ListRow.tsx'
import { P } from '../paths.ts'
import { connections as c } from '../../mocks/bandyLight.ts'
import { useMembership } from '../auth/membership.ts'
import { DEMO } from '../demo.ts'
import ConnectionGraph from '../components/ConnectionGraph.tsx'
import Sheet from '../components/Sheet.tsx'
import Button from '../components/Button.tsx'
import { downloadConnectionImage } from '../share/share.ts'
import './C1Connections.css'

/**
 * C1 우리가 만난 밴드 (연결 지도) — Figma 264:2
 *
 * 관계 그래프는 React Flow(ConnectionGraph)로 그립니다.
 * 선 굵기는 함께한 횟수이고, 활동이 없다고 가늘어지지 않습니다.
 *
 * **아직 그릴 것이 없습니다.** 합동 공연과 응원은 서버에 쌓이는 기록인데
 * 그 기록을 만드는 길이 아직 없습니다. 적어 둔 여섯 팀(멜로딕·렉사·
 * 하모닉·아카펠라·손아픔·블루노트)을 보여 주면, 처음 들어온 동아리가
 * 자기가 여섯 팀과 공연한 줄 압니다.
 */
const C1Connections = () => {
  const navigate = useNavigate()
  const { membership } = useMembership()
  /** 기록이 생기면 여기에 들어옵니다 — 지금은 만드는 길이 없습니다 */
  const rows: typeof c.list = DEMO ? c.list : []
  const owner = membership?.kind === 'club' ? membership.clubName : ''
  const [archiveOpen, setArchiveOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState<'done' | 'failed' | null>(null)

  // 「이미지로 저장해 공유할 수 있어요」 — 화면의 연결 지도를 그대로 그림으로 옮깁니다
  const saveImage = async () => {
    setSaving(true)
    setSaved(null)
    const result = await downloadConnectionImage({
      owner: owner || c.ownerName,
      year: new Date().getFullYear(),
      bands: rows.map((row) => ({
        initial: row.initial,
        name: row.name,
        sub: row.sub,
        warm: row.warm,
      })),
      caption: c.lead,
    })
    setSaving(false)
    setSaved(result === 'downloaded' ? 'done' : 'failed')
  }

  return (
    <Phone>
      <TopBar
        title="우리의 연결"
        right={
          <MoreMenu
            items={[
              { label: '교류 단계란?', sub: '어떻게 올라가는지 보기', to: P.connectionStages },
              { label: '최근 연결된 동아리', to: P.connected },
            ]}
          />
        }
      />
      <div className="lui-body">
        <div className="c1">
          <div className="c1__gap-14" />
          <h1 className="c1__headline">
            {owner ? `${owner}이 만난 밴드` : '아직 만난 밴드가 없어요'}
          </h1>

          <div className="c1__gap-14" />
          <p className="c1__lead">{c.lead}</p>

          {rows.length > 0 && (
            <>
              <div className="c1__gap-14" />
              <ConnectionGraph owner={owner} onSelect={(id) => navigate(P.connection(id))} />

              <div className="c1__gap-14" />
              <div className="c1__legend">
                {c.legend.map((item) => (
                  <span key={item.label} className="c1__legend-item">
                    <span className={`c1__legend-bar c1__legend-bar--${item.tone}`} />
                    {item.label}
                  </span>
                ))}
              </div>
            </>
          )}

          <div className="c1__gap-26" />
          <SectionHeader title="연결된 밴드" aside={`${rows.length}팀`} />
          <div className="lui-card c1__list">
            {rows.length === 0 && (
              <p className="c1__none">
                합동 공연을 한 번 하거나 다른 동아리 공연에 응원을 가면 여기에 쌓입니다.
              </p>
            )}
            {rows.map((row) => (
              <button
                key={row.name}
                type="button"
                className="c1-row"
                onClick={() => navigate(P.connection(row.id))}
              >
                <span className="c1-row__avatar">{row.initial}</span>
                <span className="c1-row__main">
                  <span className="c1-row__name">{row.name}</span>
                  <span className="c1-row__sub">{row.sub}</span>
                  <span className="c1-row__track">
                    <span
                      className={`c1-row__fill${row.warm ? ' c1-row__fill--warm' : ''}`}
                      style={{ width: `${row.ratio * 100}%` }}
                    />
                  </span>
                </span>
                <span className="c1-row__chev">›</span>
              </button>
            ))}
          </div>

          <div className="c1__gap-26" />
          <div className="lui-card c1__archive">
            <ListRow
              avatar={c.archive.initial}
              title={c.archive.title}
              sub={c.archive.sub}
              chevron
              onClick={() => setArchiveOpen(true)}
            />
            {/* 설명 화면(C3)으로 가는 길 — 평소엔 눈에 띌 필요가 없어 맨 아래에 둡니다 */}
            <ListRow
              avatar={c.stagesRow.initial}
              title={c.stagesRow.title}
              sub={c.stagesRow.sub}
              chevron
              onClick={() => navigate(P.connectionStages)}
            />
          </div>

          <div className="c1__gap-14" />
          <p className="c1__notice">{c.notice}</p>
        </div>
      </div>
      <Sheet open={archiveOpen} title={`올해 만난 밴드 ${c.list.length}팀`} onClose={() => setArchiveOpen(false)}>
        <p className="lui-menu__note">
          연결 지도를 인스타 세로 크기(1080×1350)로 그려 사진으로 내려받습니다. 스토리나 피드에
          그대로 올리면 됩니다.
        </p>
        <Button block disabled={saving} onClick={saveImage}>
          {saving ? '만드는 중…' : '이미지로 저장'}
        </Button>
        {saved === 'done' && <p className="c1__saved">저장했어요. 사진첩을 확인해 주세요.</p>}
        {saved === 'failed' && (
          <p className="c1__saved c1__saved--bad">저장하지 못했어요. 다시 눌러 주세요.</p>
        )}
      </Sheet>
      <TabBar active="club" />
    </Phone>
  )
}

export default C1Connections
