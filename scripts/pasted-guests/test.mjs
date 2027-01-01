/** `npm run test:pasted-guests` — 붙여 넣은 명단을 제대로 읽는지 */
import assert from 'node:assert/strict'
import { parseGuestLines } from '../../src/new/lightui/tickets/pastedGuests.ts'

// 구글 폼 응답 시트를 그대로 복사한 모양 (제목 줄 · 응답 시각 · 동의 칸 포함)
const sheet = [
  '타임스탬프\t성함\t예매 수량\t전화번호 뒷자리\t동의',
  '2026. 12. 25 오후 3:12:44\t홍길동\t2\t1234\t확인했습니다.',
  '2026. 12. 26 오전 10:01:09\t김하나\t1매\t0042\t확인했습니다.',
  '',
  '2026. 12. 27 오후 9:30:00\tLee Jiwoo\t3\t010-9876-5432\t확인했습니다.',
].join('\n')
assert.deepEqual(parseGuestLines(sheet), [
  { name: '홍길동', headcount: 2, phoneTail: '1234' },
  { name: '김하나', headcount: 1, phoneTail: '0042' },
  { name: 'Lee Jiwoo', headcount: 3, phoneTail: '5432' },
])

// 손으로 적은 줄 · 쉼표 · 매수나 뒷자리가 빠진 줄
assert.deepEqual(parseGuestLines('박둘 2 7777\n최셋, 5678\n정넷'), [
  { name: '박둘', headcount: 2, phoneTail: '7777' },
  { name: '최셋', headcount: 1, phoneTail: '5678' },
  { name: '정넷', headcount: 1, phoneTail: '' },
])

// 시트가 앞의 0 을 지운 뒷자리(세 자리)는 0 을 채웁니다
assert.deepEqual(parseGuestLines('오다섯\t1\t123'), [{ name: '오다섯', headcount: 1, phoneTail: '0123' }])
assert.deepEqual(parseGuestLines('  \n\n'), [])

// 엑셀 파일 — 화면이 하는 것과 같은 길(첫 시트 → 탭으로 나눈 글)로 읽습니다
{
  const XLSX = await import('xlsx')
  const sheet = XLSX.utils.aoa_to_sheet([
    ['타임스탬프', '성함', '예매 수량', '전화번호', '동의'],
    [46381.634, '엑셀하나', 2, '010-1234-5678', '확인했습니다.'],
    [46382.1, '엑셀둘', 1, 1098765432, '확인했습니다.'],
  ])
  const book = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(book, sheet, '응답')
  const again = XLSX.read(XLSX.write(book, { type: 'array', bookType: 'xlsx' }), { type: 'array' })
  const text = XLSX.utils.sheet_to_csv(again.Sheets[again.SheetNames[0]], { FS: '\t', blankrows: false })
  assert.deepEqual(parseGuestLines(text), [
    { name: '엑셀하나', headcount: 2, phoneTail: '5678' },
    { name: '엑셀둘', headcount: 1, phoneTail: '5432' },
  ])
}
console.log('pasted-guests ok')
