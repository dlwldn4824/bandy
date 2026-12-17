import { motion } from 'motion/react'
import { useReducedMotion } from '../useReducedMotion.ts'
import mark from '../assets/logo-mark.png'

const EASE = [0.19, 1, 0.22, 1] as const

/* 홈 화면 한 장 — 4칸 × 3줄. 밴디가 놓인 칸만 채우고 나머지는 비워 둡니다. */
const SLOTS = 12
const BANDY_AT = 6

/* 순서마다 붙는 작은 그림. 화면 캡처 대신 선 몇 개로만 그립니다. */
function Glyph({ kind }: { kind: 'share' | 'add' | 'app' }) {
  if (kind === 'share') {
    return (
      <svg viewBox="0 0 24 24" className="b-home__glyph" aria-hidden="true">
        <path d="M8.5 10H7a1.5 1.5 0 0 0-1.5 1.5v7A1.5 1.5 0 0 0 7 20h10a1.5 1.5 0 0 0 1.5-1.5v-7A1.5 1.5 0 0 0 17 10h-1.5" />
        <path d="M12 14.5V3.5M8.5 7 12 3.5 15.5 7" />
      </svg>
    )
  }
  if (kind === 'add') {
    return (
      <svg viewBox="0 0 24 24" className="b-home__glyph" aria-hidden="true">
        <rect x="4" y="4" width="16" height="16" rx="4.5" />
        <path d="M12 8.5v7M8.5 12h7" />
      </svg>
    )
  }
  return (
    <svg viewBox="0 0 24 24" className="b-home__glyph b-home__glyph--fill" aria-hidden="true">
      <rect x="4" y="4" width="16" height="16" rx="4.5" />
    </svg>
  )
}

/**
 * 홈 화면에 추가 — 앱을 따로 설치하지 않고 앱처럼 여는 방법.
 *
 * 공연장 구역(Venue)과 같은 짜임입니다. 왼쪽에 글, 오른쪽에 그림 한 장.
 * 그림도 대관표처럼 칸만 그려 두고 하나만 채웁니다.
 *
 * 여기 적는 것은 실제로 되는 일뿐입니다. 아이폰 위젯은 웹으로 만들 수 없어서
 * 적지 않습니다 (네이티브 앱이 있어야 합니다).
 */
export default function HomeInstall() {
  const reduced = useReducedMotion()

  return (
    <section className="b-home" id="install">
      <div className="b-home__text">
        <p className="b-kicker">앱처럼 쓰기</p>
        <h2 className="b-home__h">
          홈 화면에 추가하시면
          <br />
          앱처럼 열립니다.
        </h2>
        <p className="b-home__body">
          앱을 따로 설치하지 않으셔도 됩니다. 홈 화면의 밴디 아이콘을 누르시면 주소창 없이 열리고, 예매한 티켓과 입장 QR은 내 티켓 탭에서 바로 확인하실 수 있습니다. 알림을 켜시면 입금 확인과 공연 일정 변경을 폰 알림으로 받으실 수 있습니다.
        </p>

        <p className="b-home__for">아이폰 · 사파리</p>
        <ol className="b-home__steps">
          <li className="b-home__step">
            <span className="b-home__n">01</span>
            <Glyph kind="share" />
            <p>
              사파리에서 공유 버튼을 누릅니다.
              <small>버튼이 보이지 않으면 ··· 메뉴 안에 있습니다.</small>
            </p>
          </li>
          <li className="b-home__step">
            <span className="b-home__n">02</span>
            <Glyph kind="add" />
            <p>
              목록에서 <b>홈 화면에 추가</b>를 선택합니다.
            </p>
          </li>
          <li className="b-home__step">
            <span className="b-home__n">03</span>
            <Glyph kind="app" />
            <p>
              홈 화면의 밴디 아이콘을 누릅니다.
              <small>이때부터 주소창 없이 열립니다.</small>
            </p>
          </li>
        </ol>

        <p className="b-home__note">
          안드로이드는 크롬 메뉴(⋮)에서 <b>홈 화면에 추가</b>를 누르시면 됩니다.
          <br />
          카카오톡이나 인스타그램 안에서 열린 화면에는 이 메뉴가 없습니다. 사파리나 크롬으로
          여신 뒤에 진행해 주세요.
        </p>
      </div>

      <motion.figure
        className="b-home__fig"
        role="img"
        aria-label="홈 화면에 놓인 밴디 아이콘"
        initial={reduced ? false : { opacity: 0, y: 12 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.4 }}
        transition={{ duration: 0.55, ease: EASE }}
      >
        <figcaption className="b-home__cap">
          <span>홈 화면</span>
          <em>예시</em>
        </figcaption>

        <div className="b-home__grid" aria-hidden="true">
          {Array.from({ length: SLOTS }, (_, i) => (
            <div className="b-home__app" data-on={i === BANDY_AT ? '1' : '0'} key={i}>
              <span className="b-home__tile">{i === BANDY_AT && <img src={mark} alt="" />}</span>
              <span className="b-home__name">{i === BANDY_AT ? '밴디' : ''}</span>
            </div>
          ))}
        </div>
      </motion.figure>
    </section>
  )
}
