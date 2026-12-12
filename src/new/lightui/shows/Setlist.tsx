import './crew.css'

/**
 * 셋리스트 한 벌 — 「1부」 「2부」 「앵콜」 은 곡이 아니라 구분 줄입니다.
 *
 * 한 줄에 한 곡으로만 읽어서, 1부 · 2부로 나눠 적으면 「1부」 가 1번 곡이
 * 되고 곡 수도 그만큼 늘었습니다. 구분 줄은 번호를 매기지 않고, 번호는
 * 부마다 1번부터 다시 셉니다.
 */
export type SetlistRow = { kind: 'part'; text: string } | { kind: 'song'; no: number; text: string }

const PART = /^(\d+\s*부|앵콜|앙코르|encore|인터미션|intermission|오프닝|opening)$/i

export function setlistRows(description: string): SetlistRow[] {
  const rows: SetlistRow[] = []
  let no = 0
  for (const raw of description.split('\n')) {
    const line = raw.trim()
    if (!line) continue
    if (PART.test(line)) {
      rows.push({ kind: 'part', text: line })
      no = 0
      continue
    }
    no += 1
    // 붙여 넣은 글의 「1. 」 「* 」 는 떼어 냅니다 — 번호는 여기서 매깁니다
    rows.push({ kind: 'song', no, text: line.replace(/^(\d+[.)]|[*•·-])\s+/, '') })
  }
  return rows
}

/** 곡 수 — 구분 줄은 세지 않습니다 */
export const songCount = (rows: SetlistRow[]) => rows.filter((r) => r.kind === 'song').length

const Setlist = ({ rows, card }: { rows: SetlistRow[]; card?: boolean }) => (
  <ol className={`cw-set${card ? ' lui-card' : ''}`} style={card ? { padding: '4px 16px' } : undefined}>
    {rows.map((row, i) =>
      row.kind === 'part' ? (
        <li key={`${i}-${row.text}`} className="cw-set__part">
          {row.text}
        </li>
      ) : (
        <li key={`${i}-${row.text}`}>
          <span className="cw-set__no">{row.no}</span>
          <span>{row.text}</span>
        </li>
      ),
    )}
  </ol>
)

export default Setlist
