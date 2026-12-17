import { useEffect, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import Phone from '../components/Phone.tsx'
import TopBar from '../components/TopBar.tsx'
import TabBar from '../components/TabBar.tsx'
import Button from '../components/Button.tsx'
import { P } from '../paths.ts'
import { useMembership } from '../auth/membership.ts'
import PosterPicker from '../shows/PosterPicker.tsx'
import { useShowEdit, saveShow, saveFailMessage, type ShowDraft } from '../shows/showEdit.ts'
import { STAGE, type Stage } from '../shows/stage.ts'
import { showMissing } from '../../mocks/bandyLight.ts'
import CoHosts from '../shows/CoHosts.tsx'
import ShopEditor from '../shows/ShopEditor.tsx'
import ListRow from '../components/ListRow.tsx'
import Toggle from '../components/Toggle.tsx'
import { extrasFailMessage, saveExtras, type Encore } from '../shows/extras.ts'
import NaverFind from '../shows/NaverFind.tsx'
import SetlistTable from '../shows/SetlistTable.tsx'
import './S10bShowEdit.css'

/**
 * S10b 공연 정보 수정.
 *
 * 올린 공연을 고치는 길이 아예 없었습니다. 공연 상태 화면에는 단계를
 * 옮기는 버튼만 있어서, 포스터가 뒤늦게 나오거나 공연장이 바뀌거나
 * 셋리스트가 정해지면 공연을 지우고 다시 만드는 수밖에 없었습니다 —
 * 예매가 들어온 공연에서는 그마저 못 합니다.
 *
 * 만들기(S10)와 한 화면으로 합치지 않았습니다. 만들기에는 단계 표시와
 * 공연장 고르기(밴디 연결 / 직접 잡음)와 함께 설 팀 부르기가 붙어
 * 있는데, 고칠 때 물어야 할 것은 그게 아니라 **문서에 적힌 값**입니다.
 *
 * 들어오면 **서버에 적힌 값으로 칸을 채우고** 시작합니다. 빈 폼이 뜨면
 * 제목 하나 고치려고 들어온 사람이 나머지를 다 지웁니다.
 */
const S10bShowEdit = () => {
  const navigate = useNavigate()
  const location = useLocation()
  const { showId = '' } = useParams()
  const load = useShowEdit(showId)
  const { memberships, switchMembership } = useMembership()

  const [draft, setDraft] = useState<ShowDraft | null>(null)
  const [posterBusy, setPosterBusy] = useState(false)
  const [shopBusy, setShopBusy] = useState(false)
  const [encore, setEncore] = useState<Encore | null>(null)
  const [flipping, setFlipping] = useState(false)
  const [encoreMsg, setEncoreMsg] = useState('')
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState('')

  // 받아 온 값을 칸에 한 번 옮깁니다. 매 번 덮으면 적는 중에 되돌아갑니다.
  const loaded = load.state === 'found' ? load.draft : null
  useEffect(() => {
    if (loaded) setDraft(loaded)
  }, [loaded])
  const loadedEncore = load.state === 'found' ? load.encore : null
  useEffect(() => {
    if (loadedEncore) setEncore(loadedEncore)
  }, [loadedEncore])

  /*
    포스터를 올릴 때 서버는 **지금 켜 둔 동아리**로 올립니다. 두 동아리를
    운영하는 사람이 다른 쪽을 켜 둔 채 들어오면, 포스터가 남의 칸에
    올라가고 공연에는 안 붙습니다(서버가 그 주소를 버립니다).
  */
  const ownerId = load.state === 'found' ? load.keep.clubId : ''
  useEffect(() => {
    if (ownerId && memberships.some((m) => m.clubId === ownerId && m.role === 'manager')) {
      switchMembership(ownerId)
    }
  }, [ownerId, memberships, switchMembership])

  if (load.state === 'loading' || (load.state === 'found' && !draft)) {
    return (
      <Phone>
        <TopBar title="공연 정보 수정" />
        <div className="lui-body">
          <div className="s10b">
            <div className="s10b__gap-26" />
            <p className="s10b__loading">불러오는 중…</p>
          </div>
        </div>
      </Phone>
    )
  }

  // 모르는 공연이면 빈 폼을 띄우지 않습니다 — 저장하면 새 공연이 생깁니다
  if (load.state === 'missing' || !draft) {
    return (
      <Phone>
        <TopBar title="공연 정보 수정" />
        <div className="lui-body">
          <div className="s10b">
            <div className="s10b__gap-26" />
            <div className="lui-card s10b-alone">
              <p className="s10b-alone__title">{showMissing.title}</p>
              <p className="s10b-alone__body">{showMissing.body}</p>
            </div>
          </div>
        </div>
        <TabBar active="ops" />
      </Phone>
    )
  }

  const keep = load.keep
  /** 공연 상세에서 들어왔는가 — 저장 뒤 그 자리로 돌아갑니다 */
  const fromShow = (location.state as { from?: string } | null)?.from === 'show'
  const now = STAGE[load.stage as Stage]
  const set = (patch: Partial<ShowDraft>) => setDraft({ ...draft, ...patch })
  const ready = draft.title.trim() !== '' && draft.at !== ''

  return (
    <Phone>
      <TopBar title="공연 정보 수정" />
      <div className="lui-body">
        <div className="s10b">
          <div className="s10b__gap-14" />
          {/*
            고치는 것은 **정보**뿐이라고 먼저 적어 둡니다. 예매 중인 공연의
            제목을 고치러 들어온 사람이 저장을 누르기 전에 「예매가 닫히는
            건 아닐까」 를 혼자 걱정하지 않게.
          */}
          <p className="s10b__scope">
            공연 정보만 수정됩니다. {now ? `지금은 「${now.label}」 이며, 상태는` : '공연 상태는'}{' '}
            그대로 유지됩니다.
          </p>

          <div className="s10b__gap-22" />
          <span className="s10b__label">포스터</span>
          <PosterPicker
            poster={draft.poster}
            onChange={(poster) => set({ poster })}
            onBusy={setPosterBusy}
          />

          <div className="s10b__gap-22" />
          <span className="s10b__label">공연명</span>
          <input
            className="lui-input"
            value={draft.title}
            onChange={(e) => set({ title: e.target.value })}
            maxLength={40}
          />

          <div className="s10b__gap-14" />
          <span className="s10b__label">주최 동아리</span>
          <CoHosts
            hostId={keep.clubId}
            hostName={load.clubName}
            value={draft.coHosts}
            onChange={(coHosts) => set({ coHosts })}
          />

          <div className="s10b__gap-14" />
          <span className="s10b__label">일시</span>
          <input
            className="lui-input"
            type="datetime-local"
            value={draft.at}
            onChange={(e) => set({ at: e.target.value })}
          />

          <div className="s10b__gap-14" />
          <span className="s10b__label">입장 시각</span>
          <input
            className="lui-input"
            type="time"
            value={draft.doorsAt}
            onChange={(e) => set({ doorsAt: e.target.value })}
          />
          <p className="s10b__hint">공연 시작 전 관객 입장을 시작하는 시각입니다. 입력하지 않아도 됩니다.</p>

          <div className="s10b__gap-14" />
          <span className="s10b__label">공연장</span>
          <input
            className="lui-input"
            value={draft.venueName}
            onChange={(e) => set({ venueName: e.target.value })}
            placeholder="예) 복합문화공간 몽향"
            maxLength={80}
          />
          <NaverFind query={draft.venueName} />

          <div className="s10b__gap-14" />
          <span className="s10b__label">공연장 주소</span>
          <input
            className="lui-input"
            value={draft.venueAddress}
            onChange={(e) => set({ venueAddress: e.target.value })}
            placeholder="예) 서울 노원구 동일로 239길 53"
            maxLength={160}
          />
          <p className="s10b__hint">
            도로명 주소를 입력하시면 공연 화면과 지도 탭에 공연장이 표시되고 길찾기를 쓸 수 있습니다.
          </p>

          <div className="s10b__gap-14" />
          <span className="s10b__label">티켓 가격</span>
          <input
            className="lui-input"
            type="text"
            inputMode="numeric"
            value={draft.price}
            onChange={(e) => set({ price: e.target.value.replace(/[^0-9,]/g, '') })}
            placeholder="비워 두면 무료"
            maxLength={9}
          />
          <p className="s10b__hint">
            무료 공연은 예매하는 순간 확정되고 계좌 안내가 나오지 않습니다. 굿즈 · 음료를 함께 사면 해당 금액만 입금받습니다.
          </p>

          <div className="s10b__gap-14" />
          <span className="s10b__label">좌석</span>
          <input
            className="lui-input"
            type="text"
            inputMode="numeric"
            value={draft.capacity}
            onChange={(e) => set({ capacity: e.target.value.replace(/[^0-9,]/g, '') })}
            placeholder="비워 두면 제한 없음"
            maxLength={7}
          />
          <p className="s10b__hint">
            입력하신 수만큼만 판매됩니다. 이미 받은 예매보다 적게 줄이지 마세요.
          </p>

          <div className="s10b__gap-22" />
          <span className="s10b__label">공연 소개</span>
          <textarea
            className="lui-input s10b__area"
            value={draft.description}
            onChange={(e) => set({ description: e.target.value.slice(0, 2000) })}
            placeholder="공연 화면에 표시되는 소개 글입니다"
          />
          <p className="s10b__hint">{draft.description.length} / 2000자 · 공연 화면에 표시됩니다</p>

          <div className="s10b__gap-22" />
          {/* 소개와 한 칸이었습니다. 소개 글이 1번 곡으로 세어지고, 셋리스트를
              적으면 공연 화면의 소개가 곡 목록이 됐습니다 */}
          <span className="s10b__label">셋리스트</span>
          <SetlistTable value={draft.setlist} onChange={(setlist) => set({ setlist })} />
          <p className="s10b__hint">예매한 사람의 티켓과 공연진에게 표시됩니다</p>

          {/*
            만들 때 적을 수 있는 것은 여기서도 다 고칠 수 있어야 합니다. 굿즈 ·
            음료는 「공연 만들기」 에만 칸이 있어서, 만든 뒤에는 다른 화면을
            찾아가야 했습니다.
          */}
          <div className="s10b__gap-22" />
          <span className="s10b__label">굿즈 · 음료</span>
          <ShopEditor items={draft.shop} onChange={(shop) => set({ shop })} onBusy={setShopBusy} />
          <p className="s10b__hint">공연 화면에 사진 · 가격 · 수량이 표시됩니다.</p>

          <div className="s10b__gap-22" />
          <span className="s10b__label">추가 설정</span>
          <div className="lui-card s10b__more">
            <ListRow
              title="함께 공연하는 팀"
              sub="모집 글로 찾기"
              chevron
              onClick={() => navigate(P.recruitNew)}
            />
          </div>

          {/*
            앵콜 투표가 켜져 있는지 이 화면에서 보여야 합니다. 줄만 있으면 들어가
            보기 전에는 받고 있는지 알 수 없었습니다. 켜고 끄는 것은 누르는 즉시
            저장됩니다 (아래 「저장하기」 와 따로).
          */}
          <div className="s10b__gap-22" />
          <span className="s10b__label">앵콜 곡 투표</span>
          <div className="lui-card s10b__encore">
            <div className="s10b__encore-top">
              <span className="s10b__encore-text">
                <b>{encore?.on ? '투표 받는 중' : '투표 꺼짐'}</b>
                <span>
                  {!encore || encore.all.length < 2
                    ? '셋리스트에 곡이 두 곡 이상 있어야 켤 수 있습니다. 셋리스트를 저장하신 뒤 켜 주세요.'
                    : encore.on
                      ? `셋리스트 ${encore.all.length}곡 중 ${encore.songs.length}곡이 입장한 관객의 티켓에 표시됩니다.`
                      : `켜시면 셋리스트 ${encore.all.length}곡이 입장한 관객의 티켓에 표시됩니다.`}
                </span>
              </span>
              <Toggle
                on={encore?.on === true}
                label="앵콜 곡 투표"
                disabled={!encore || encore.all.length < 2 || flipping}
                onChange={(next) => {
                  setEncoreMsg('')
                  setFlipping(true)
                  void saveExtras(showId, { encore: { on: next } })
                    .then((saved) => setEncore(saved.encore))
                    .catch((e) => setEncoreMsg(extrasFailMessage(e)))
                    .finally(() => setFlipping(false))
                }}
              />
            </div>
            {encoreMsg && <p className="s10b__failed">{encoreMsg}</p>}
            {encore && encore.all.length >= 2 && (
              <ListRow
                title="곡 선택 · 투표 결과"
                sub={encore.excluded.length > 0 ? `${encore.excluded.length}곡 제외` : '셋리스트 전곡'}
                chevron
                onClick={() => navigate(P.showExtras(showId))}
              />
            )}
          </div>

          <div className="s10b__gap-26" />
          {/* 「공연 삭제」 를 찾는 사람은 수정 화면부터 엽니다 — 묻는 자리는 공연 단계 화면 하나 */}
          <button
            type="button"
            className="s10b__remove"
            onClick={() => navigate(`${P.showStage(showId)}?ask=remove`)}
          >
            공연 삭제
          </button>
          <div className="s10b__gap-26" />
        </div>
      </div>

      <div className="lui-bottombar">
        {failed && <p className="s10b__failed">{failed}</p>}
        <Button
          block
          disabled={!ready || posterBusy || shopBusy || saving}
          onClick={() => {
            setFailed('')
            setSaving(true)
            void saveShow(showId, draft, keep)
              /*
                고친 것이 어떻게 보이는지 바로 봐야 합니다 — 상세로 보냅니다.

                기록을 새로 쌓지 않습니다. 쌓으면 상세에서 뒤로를 눌렀을 때 방금
                나온 수정 화면으로 되돌아갑니다. 상세에서 들어왔으면 그 자리로
                돌아가고, 아니면 수정 화면이 있던 자리를 상세로 바꿉니다.
              */
              .then(() => {
                if (fromShow && location.key !== 'default') navigate(-1)
                else navigate(P.show(showId), { replace: true })
              })
              .catch((e) => setFailed(saveFailMessage(e)))
              .finally(() => setSaving(false))
          }}
        >
          {posterBusy
            ? '포스터 올리는 중…'
            : shopBusy
              ? '사진 올리는 중…'
            : saving
              ? '저장하는 중…'
              : ready
                ? '저장하기'
                : '공연명과 일시를 입력해 주세요'}
        </Button>
      </div>
      <TabBar active="ops" />
    </Phone>
  )
}

export default S10bShowEdit
