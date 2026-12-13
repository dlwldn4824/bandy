import { useEffect, useRef, useState } from 'react'
import './SetlistTable.css'

/**
 * 셋리스트를 표로 받습니다 — 곡 제목 | 가수.
 *
 * 전에는 한 칸에 「가수 — 제목」 을 줄마다 적게 했습니다. 순서를 거꾸로
 * 적는 사람, 구분자를 빼먹는 사람이 섞였습니다. 칸을 나누면 고민할 것이
 * 없습니다.
 *
 * 저장하는 모양은 그대로입니다. 한 줄에 한 곡(「제목 — 가수」), 「1부」
 * 「앵콜」 만 적은 줄은 구분 줄. 공연 화면 · 앵콜 투표가 이 줄을 읽습니다.
 */
type Row = { kind: 'song'; title: string; artist: string } | { kind: 'part'; text: string }

const PART = /^(\d+\s*부|앵콜|앙코르|encore|인터미션|intermission|오프닝|opening)$/i
const SPLIT = /\s+[—–-]\s+/

function parse(text: string): Row[] {
  const rows: Row[] = []
  for (const raw of text.split('\n')) {
    const line = raw.trim()
    if (!line) continue
    if (PART.test(line)) {
      rows.push({ kind: 'part', text: line })
      continue
    }
    const body = line.replace(/^(\d+[.)]|[*•·-])\s+/, '')
    const [title, ...rest] = body.split(SPLIT)
    rows.push({ kind: 'song', title: title.trim(), artist: rest.join(' - ').trim() })
  }
  return rows
}

function serialize(rows: Row[]): string {
  return rows
    .map((r) => {
      if (r.kind === 'part') return r.text.trim()
      const title = r.title.trim()
      const artist = r.artist.trim()
      if (!title && !artist) return ''
      return artist ? `${title || '제목 미정'} — ${artist}` : title
    })
    .filter(Boolean)
    .join('\n')
}

const PARTS = ['1부', '2부', '앵콜']
const blank = (): Row => ({ kind: 'song', title: '', artist: '' })

export default function SetlistTable({
  value,
  onChange,
  max = 3000,
}: {
  value: string
  onChange: (next: string) => void
  max?: number
}) {
  const [rows, setRows] = useState<Row[]>(() => {
    const r = parse(value)
    return r.length ? r : [blank()]
  })
  // 화면이 저장된 값을 늦게 받아 오면(수정 화면) 그 값으로 다시 그립니다.
  // 내가 보낸 값이 돌아온 것이면 그대로 둡니다 — 적는 중인 빈 줄이 날아갑니다
  const sent = useRef(value)
  useEffect(() => {
    if (value === sent.current) return
    sent.current = value
    const r = parse(value)
    setRows(r.length ? r : [blank()])
  }, [value])

  const commit = (next: Row[]) => {
    setRows(next)
    const text = serialize(next).slice(0, max)
    sent.current = text
    onChange(text)
  }
  const patch = (i: number, p: Partial<{ title: string; artist: string; text: string }>) =>
    commit(rows.map((r, j) => (j === i ? ({ ...r, ...p } as Row) : r)))
  const move = (i: number, d: -1 | 1) => {
    const j = i + d
    if (j < 0 || j >= rows.length) return
    const next = rows.slice()
    ;[next[i], next[j]] = [next[j], next[i]]
    commit(next)
  }

  let no = 0
  return (
    <div className="slt">
      <div className="slt__head" aria-hidden>
        <span className="slt__no">#</span>
        <span>곡 제목</span>
        <span>가수</span>
        <span />
      </div>
      {rows.map((r, i) => {
        if (r.kind === 'part') {
          no = 0
          return (
            <div key={i} className="slt__row slt__row--part">
              <span className="slt__no" />
              <input
                className="slt__in slt__in--part"
                value={r.text}
                onChange={(e) => patch(i, { text: e.target.value.slice(0, 20) })}
                aria-label="구분"
              />
              <span className="slt__acts">
                <button type="button" onClick={() => move(i, -1)} aria-label="위로">↑</button>
                <button type="button" onClick={() => move(i, 1)} aria-label="아래로">↓</button>
                <button type="button" onClick={() => commit(rows.filter((_, j) => j !== i))} aria-label="줄 빼기">×</button>
              </span>
            </div>
          )
        }
        no += 1
        return (
          <div key={i} className="slt__row">
            <span className="slt__no">{no}</span>
            <input
              className="slt__in"
              value={r.title}
              onChange={(e) => patch(i, { title: e.target.value.slice(0, 80) })}
              placeholder="곡 제목"
              aria-label={`${no}번 곡 제목`}
            />
            <input
              className="slt__in"
              value={r.artist}
              onChange={(e) => patch(i, { artist: e.target.value.slice(0, 60) })}
              placeholder="가수"
              aria-label={`${no}번 곡 가수`}
            />
            <span className="slt__acts">
              <button type="button" onClick={() => move(i, -1)} aria-label="위로">↑</button>
              <button type="button" onClick={() => move(i, 1)} aria-label="아래로">↓</button>
              <button
                type="button"
                onClick={() => {
                  const next = rows.filter((_, j) => j !== i)
                  commit(next.length ? next : [blank()])
                }}
                aria-label="곡 빼기"
              >
                ×
              </button>
            </span>
          </div>
        )
      })}
      <div className="slt__add">
        <button type="button" className="slt__add-song" onClick={() => commit([...rows, blank()])}>
          + 곡 추가
        </button>
        {PARTS.map((p) => (
          <button key={p} type="button" className="slt__add-part" onClick={() => commit([...rows, { kind: 'part', text: p }])}>
            + {p}
          </button>
        ))}
      </div>
    </div>
  )
}
