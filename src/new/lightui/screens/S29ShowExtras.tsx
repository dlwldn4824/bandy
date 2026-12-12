import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import Phone from '../components/Phone.tsx'
import TopBar from '../components/TopBar.tsx'
import SectionHeader from '../components/SectionHeader.tsx'
import Toggle from '../components/Toggle.tsx'
import Button from '../components/Button.tsx'
import ShopEditor from '../shows/ShopEditor.tsx'
import { usePublicShow } from '../shows/publicShow.ts'
import {
  ENCORE_SONGS_MAX,
  extrasFailMessage,
  loadEncoreTally,
  saveExtras,
  songsFromText,
  type EncoreTally,
  type ShopItem,
} from '../shows/extras.ts'
import { setlistRows } from '../shows/setlistRows.ts'
import { P } from '../paths.ts'
import './S29ShowExtras.css'

/**
 * 굿즈 · 음료 · 앵콜 곡 투표 — 공연 하나에 딸린 것을 운영진이 고칩니다.
 *
 * 목록과 후보 곡은 「저장」 을 눌러야 올라갑니다. 투표를 켜고 끄는 것은 누르는
 * 즉시 올라갑니다. 공연 중에 무대 옆에서 누르는 버튼이라 한 번에 돼야 합니다.
 */
const S29ShowExtras = () => {
  const { showId = '' } = useParams()
  const remote = usePublicShow(showId)

  const [items, setItems] = useState<ShopItem[]>([])
  const [songsText, setSongsText] = useState('')
  const [on, setOn] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [busy, setBusy] = useState(false)
  const [saving, setSaving] = useState(false)
  const [switching, setSwitching] = useState(false)
  const [note, setNote] = useState('')
  const [failed, setFailed] = useState('')
  const [tally, setTally] = useState<EncoreTally | null>(null)

  // 서버에서 읽은 값을 한 번만 채웁니다. 적는 도중에 덮어쓰면 안 됩니다
  useEffect(() => {
    if (loaded || remote.state !== 'found') return
    setItems(remote.sale.shop)
    setSongsText(remote.sale.encore.songs.join('\n'))
    setOn(remote.sale.encore.on)
    setLoaded(true)
  }, [remote, loaded])

  const readTally = () => {
    void loadEncoreTally(showId)
      .then(setTally)
      .catch(() => setTally(null))
  }
  useEffect(() => {
    if (showId) readTally()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showId])

  const songs = songsFromText(songsText)
  const setlistSongs =
    remote.state === 'found'
      ? setlistRows(remote.sale.setlist)
          .filter((row) => row.kind === 'song')
          .map((row) => row.text)
      : []

  const fail = (error: unknown) => {
    setNote('')
    setFailed(extrasFailMessage(error))
  }

  const save = () => {
    setFailed('')
    setNote('')
    setSaving(true)
    // 후보가 둘 밑으로 줄면 켜 둘 수 없습니다 — 같이 끕니다
    const nextOn = on && songs.length >= 2
    void saveExtras(showId, { shop: items.filter((item) => item.name.trim() !== ''), encore: { on: nextOn, songs } })
      .then((saved) => {
        setItems(saved.shop)
        setSongsText(saved.encore.songs.join('\n'))
        setOn(saved.encore.on)
        setNote('저장했습니다.')
        readTally()
      })
      .catch(fail)
      .finally(() => setSaving(false))
  }

  const flip = (next: boolean) => {
    if (next && songs.length < 2) {
      setNote('')
      setFailed('투표를 켜려면 후보 곡이 두 곡 이상 있어야 합니다.')
      return
    }
    setFailed('')
    setNote('')
    setSwitching(true)
    void saveExtras(showId, { encore: { on: next, songs } })
      .then((saved) => {
        setOn(saved.encore.on)
        setSongsText(saved.encore.songs.join('\n'))
        setNote(saved.encore.on ? '투표를 열었습니다. 입장한 티켓에 표시됩니다.' : '투표를 닫았습니다.')
        readTally()
      })
      .catch(fail)
      .finally(() => setSwitching(false))
  }

  if (remote.state === 'missing') {
    return (
      <Phone>
        <TopBar fallback={P.console} title="굿즈 · 음료 · 앵콜 투표" />
        <div className="lui-body">
          <div className="s29">
            <p className="s29__lead">공연을 찾지 못했습니다.</p>
          </div>
        </div>
      </Phone>
    )
  }

  const top = tally ? Math.max(1, ...tally.rows.map((row) => row.count)) : 1

  return (
    <Phone>
      <TopBar fallback={P.showStage(showId)} title="굿즈 · 음료 · 앵콜 투표" />
      <div className="lui-body">
        <div className="s29">
          <div className="s29__gap-14" />
          <SectionHeader title="굿즈 · 음료" aside={items.length > 0 ? `${items.length}개` : undefined} />
          <p className="s29__lead">
            등록하시면 공연 화면에 사진 · 가격 · 수량이 표시됩니다. 판매와 결제는 공연장에서 직접 하시면 됩니다.
          </p>
          <div className="s29__gap-10" />
          {loaded ? (
            <ShopEditor items={items} onChange={setItems} onBusy={setBusy} />
          ) : (
            <p className="s29__lead">불러오는 중…</p>
          )}

          <div className="s29__gap-26" />
          <SectionHeader title="앵콜 곡 투표" aside={on ? '열림' : '닫힘'} />
          <div className="lui-card s29__switch">
            <span className="s29__switch-text">
              <b>입장한 티켓에서 투표 받기</b>
              <span>입장 확인이 끝난 관객의 티켓에 후보 곡이 표시됩니다. 예매 하나에 한 표입니다.</span>
            </span>
            <Toggle on={on} onChange={flip} label="앵콜 곡 투표" disabled={!loaded || switching} />
          </div>

          <div className="s29__gap-10" />
          <span className="s29__label">후보 곡</span>
          <textarea
            className="lui-input s29__area"
            value={songsText}
            onChange={(e) => setSongsText(e.target.value.slice(0, 800))}
            placeholder={'한 줄에 한 곡'}
          />
          <p className="s29__hint">
            {songs.length} / {ENCORE_SONGS_MAX}곡 · 후보를 고치신 뒤 「저장」 을 누르셔야 반영됩니다.
          </p>
          {setlistSongs.length > 0 && songs.length === 0 && (
            <button
              type="button"
              className="s29__fill"
              onClick={() => setSongsText(setlistSongs.slice(0, ENCORE_SONGS_MAX).join('\n'))}
            >
              셋리스트에서 가져오기
            </button>
          )}

          {tally && tally.rows.length > 0 && (
            <>
              <div className="s29__gap-14" />
              <div className="lui-card s29__tally">
                <div className="s29__tally-head">
                  <b>지금까지 {tally.total}표</b>
                  <button type="button" className="s29__refresh" onClick={readTally}>
                    새로 읽기
                  </button>
                </div>
                {tally.rows.map((row) => (
                  <div key={row.song} className="s29__bar">
                    <span className="s29__bar-name">{row.song}</span>
                    <span className="s29__bar-track">
                      <span className="s29__bar-fill" style={{ width: `${(row.count / top) * 100}%` }} />
                    </span>
                    <span className="s29__bar-count">{row.count}</span>
                  </div>
                ))}
              </div>
            </>
          )}

          <div className="s29__gap-26" />
        </div>
      </div>

      <div className="lui-bottombar">
        {failed && <p className="s29__failed">{failed}</p>}
        {note && <p className="s29__note">{note}</p>}
        <Button block disabled={!loaded || busy || saving} onClick={save}>
          {busy ? '사진 올리는 중…' : saving ? '저장하는 중…' : '저장'}
        </Button>
      </div>
    </Phone>
  )
}

export default S29ShowExtras
