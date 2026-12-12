import './crew.css'

import type { SetlistRow } from './setlistRows.ts'

/** 셋리스트 한 벌을 그립니다. 줄을 읽는 규칙은 `setlistRows.ts` 에 있습니다 */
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
