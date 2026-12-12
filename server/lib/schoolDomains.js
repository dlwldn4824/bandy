/* global process */
import net from 'node:net'

/**
 * 학교와 그 학교의 메일 주소.
 *
 * 학교 인증은 `ac.kr` 로 끝나는 메일이면 어느 학교 것이든 받았습니다.
 * 광운대학교 동아리라고 적어 놓고 다른 학교 메일로 코드를 받아도 「학교
 * 인증」 딱지가 붙었습니다. 메일함을 연 사람이 그 학교 사람이라는 것만
 * 확인했고, 그 학교가 동아리에 적힌 학교인지는 안 봤습니다.
 *
 * 아래 표는 2026년 12월 12일에 KISA WHOIS(whois.kisa.or.kr)로 도메인마다
 * 등록인을 조회해, 등록인이 그 학교인 것만 남긴 것입니다. 등록인 이름이
 * 옛 교명이거나 줄임말인 곳은 옆에 조회된 이름을 적어 뒀습니다. `.edu`
 * 세 곳은 Educause WHOIS 의 등록인으로 확인했습니다.
 *
 * 표에 없는 학교(직접 적은 학교 이름)는 인증할 때 그 자리에서 같은
 * 조회를 합니다 (`registrantOf`).
 */
export const SCHOOL_DOMAINS = {
  '가천대학교': ['gachon.ac.kr'],
  '가톨릭관동대학교': ['cku.ac.kr'],
  '가톨릭대학교': ['catholic.ac.kr'],
  '감리교신학대학교': ['mtu.ac.kr'],
  '강남대학교': ['kangnam.ac.kr'],
  '강릉원주대학교': ['gwnu.ac.kr'],  // gwnu.ac.kr 등록인 「강릉대학교」
  '강원대학교': ['kangwon.ac.kr'],  // kangwon.ac.kr 등록인 「강원대」
  '건국대학교': ['konkuk.ac.kr'],  // konkuk.ac.kr 등록인 「건국대」
  '건국대학교글로컬': ['kku.ac.kr'],  // kku.ac.kr 등록인 「건국대학교충주캠퍼스」
  '경기대학교': ['kyonggi.ac.kr', 'kgu.ac.kr'],
  '경동대학교': ['kduniv.ac.kr'],
  '경복대학교': ['kbu.ac.kr'],
  '경북대학교': ['knu.ac.kr'],
  '경상국립대학교': ['gnu.ac.kr'],  // gnu.ac.kr 등록인 「경상대학교」
  '경성대학교': ['ks.ac.kr'],  // ks.ac.kr 등록인 「경성대」
  '경인교육대학교': ['ginue.ac.kr'],
  '경일대학교': ['kiu.ac.kr'],
  '경희대학교': ['khu.ac.kr'],
  '계명대학교': ['kmu.ac.kr'],
  '고려대학교': ['korea.ac.kr'],
  '고신대학교': ['kosin.ac.kr'],
  '공주교육대학교': ['gjue.ac.kr'],
  '공주대학교': ['kongju.ac.kr'],  // kongju.ac.kr 등록인 「공주대」
  '광운대학교': ['kw.ac.kr'],
  '광주과학기술원': ['gist.ac.kr'],
  '광주교육대학교': ['gnue.ac.kr'],
  '광주대학교': ['gwangju.ac.kr'],
  '국립한국해양대학교': ['kmou.ac.kr'],
  '국민대학교': ['kookmin.ac.kr'],
  '국제대학교': ['kookje.ac.kr'],
  '군산대학교': ['kunsan.ac.kr'],
  '금오공과대학교': ['kumoh.ac.kr'],
  '김포대학교': ['kimpo.ac.kr'],  // kimpo.ac.kr 등록인 「김포전문대학」
  '단국대학교': ['dankook.ac.kr'],  // dankook.ac.kr 등록인 「(학)단국대학교」
  '대구가톨릭대학교': ['cu.ac.kr'],
  '대구경북과학기술원': ['dgist.ac.kr'],  // dgist.ac.kr 등록인 「(재)대구경북과학기술원」
  '대구교육대학교': ['dnue.ac.kr'],
  '대구대학교': ['daegu.ac.kr'],
  '대림대학교': ['daelim.ac.kr'],
  '대전대학교': ['dju.ac.kr'],
  '대진대학교': ['daejin.ac.kr'],
  '덕성여자대학교': ['duksung.ac.kr'],
  '동국대학교': ['dongguk.ac.kr', 'dgu.ac.kr', 'dongguk.edu'],
  '동국대학교WISE': ['dongguk.ac.kr', 'dongguk.edu'],
  '동덕여자대학교': ['dongduk.ac.kr'],
  '동서울대학교': ['du.ac.kr', 'dsc.ac.kr'],
  '동신대학교': ['dsu.ac.kr'],
  '동아대학교': ['donga.ac.kr'],
  '동양미래대학교': ['dongyang.ac.kr'],
  '동의대학교': ['deu.ac.kr'],
  '두원공과대학교': ['doowon.ac.kr'],
  '루터대학교': ['ltu.ac.kr'],
  '명지대학교': ['mju.ac.kr'],
  '명지전문대학': ['mjc.ac.kr'],
  '목원대학교': ['mokwon.ac.kr'],
  '목포대학교': ['mokpo.ac.kr'],
  '배재대학교': ['pcu.ac.kr'],
  '배화여자대학교': ['baewha.ac.kr'],
  '백석예술대학교': ['bau.ac.kr'],
  '부경대학교': ['pknu.ac.kr'],
  '부산교육대학교': ['bnue.ac.kr'],
  '부산대학교': ['pusan.ac.kr'],
  '부산외국어대학교': ['bufs.ac.kr'],
  '삼육대학교': ['syu.ac.kr'],
  '삼육보건대학교': ['shu.ac.kr'],
  '상명대학교': ['smu.ac.kr', 'sangmyung.ac.kr'],
  '상지대학교': ['sangji.ac.kr'],
  '서강대학교': ['sogang.ac.kr'],
  '서경대학교': ['skuniv.ac.kr'],
  '서울과학기술대학교': ['seoultech.ac.kr', 'snut.ac.kr'],  // seoultech.ac.kr 등록인 「서울산업대학교」 · snut.ac.kr 등록인 「서울산업대학교」
  '서울교육대학교': ['snue.ac.kr'],
  '서울기독대학교': ['scu.ac.kr'],
  '서울대학교': ['snu.ac.kr'],
  '서울시립대학교': ['uos.ac.kr'],
  '서울신학대학교': ['stu.ac.kr'],
  '서울여자대학교': ['swu.ac.kr'],
  '서울예술대학교': ['seoularts.ac.kr'],
  '서울장신대학교': ['sjs.ac.kr'],
  '서울한영대학교': ['hytu.ac.kr'],  // hytu.ac.kr 등록인 「한영신학대학교」
  '서원대학교': ['seowon.ac.kr'],  // seowon.ac.kr 등록인 「서원대」
  '서일대학교': ['seoil.ac.kr'],
  '서정대학교': ['seojeong.ac.kr'],
  '성결대학교': ['sungkyul.ac.kr'],
  '성공회대학교': ['skhu.ac.kr'],
  '성균관대학교': ['skku.ac.kr', 'skku.edu'],
  '성신여자대학교': ['sungshin.ac.kr'],
  '세명대학교': ['semyung.ac.kr'],
  '세종대학교': ['sejong.ac.kr', 'sju.ac.kr'],
  '수원대학교': ['suwon.ac.kr'],
  '수원여자대학교': ['swc.ac.kr'],
  '숙명여자대학교': ['sookmyung.ac.kr', 'sm.ac.kr'],
  '순천대학교': ['scnu.ac.kr', 'sunchon.ac.kr'],  // sunchon.ac.kr 등록인 「순천대」
  '숭실대학교': ['ssu.ac.kr', 'soongsil.ac.kr'],
  '숭의여자대학교': ['sewc.ac.kr'],
  '신구대학교': ['shingu.ac.kr'],
  '신라대학교': ['silla.ac.kr'],
  '신한대학교': ['shinhan.ac.kr'],
  '아주대학교': ['ajou.ac.kr'],
  '아주자동차대학': ['motor.ac.kr'],
  '안동대학교': ['andong.ac.kr', 'anu.ac.kr'],
  '안양대학교': ['anyang.ac.kr'],
  '여주대학교': ['yit.ac.kr'],
  '연성대학교': ['yeonsung.ac.kr'],
  '연세대학교': ['yonsei.ac.kr'],
  '연세대학교미래': ['yonsei.ac.kr'],
  '영남대학교': ['yu.ac.kr', 'ynu.ac.kr'],
  '영진전문대학': ['yjc.ac.kr', 'yju.ac.kr'],
  '오산대학교': ['osan.ac.kr'],
  '용인대학교': ['yongin.ac.kr'],
  '용인예술과학대학교': ['ysc.ac.kr'],  // ysc.ac.kr 등록인 「용인송담대학」
  '우석대학교': ['woosuk.ac.kr'],
  '우송대학교': ['wsu.ac.kr'],
  '울산과학기술원': ['unist.ac.kr'],  // unist.ac.kr 등록인 「국립대학법인 울산과학기술대학교」
  '울산대학교': ['ulsan.ac.kr'],
  '원광대학교': ['wku.ac.kr', 'wonkwang.ac.kr'],
  '유한대학교': ['yuhan.ac.kr'],
  '육군사관학교': ['kma.ac.kr'],
  '을지대학교': ['eulji.ac.kr'],
  '이화여자대학교': ['ewha.ac.kr'],
  '인덕대학교': ['induk.ac.kr'],
  '인제대학교': ['inje.ac.kr'],
  '인천대학교': ['inu.ac.kr', 'incheon.ac.kr'],
  '인하공업전문대학': ['inhatc.ac.kr'],
  '인하대학교': ['inha.ac.kr', 'inha.edu'],
  '장안대학교': ['jangan.ac.kr'],
  '전남대학교': ['jnu.ac.kr', 'chonnam.ac.kr'],
  '전북대학교': ['jbnu.ac.kr'],
  '전주교육대학교': ['jnue.ac.kr'],
  '전주대학교': ['jj.ac.kr'],
  '정화예술대학교': ['jb.ac.kr'],
  '제주대학교': ['jejunu.ac.kr'],
  '조선대학교': ['chosun.ac.kr'],
  '중앙대학교': ['cau.ac.kr'],
  '중원대학교': ['jwu.ac.kr'],
  '진주교육대학교': ['cue.ac.kr'],
  '창원대학교': ['changwon.ac.kr'],
  '청주교육대학교': ['cje.ac.kr'],
  '청주대학교': ['cju.ac.kr'],
  '총신대학교': ['chongshin.ac.kr', 'csu.ac.kr'],
  '추계예술대학교': ['chugye.ac.kr'],
  '춘천교육대학교': ['cnue.ac.kr'],
  '충남대학교': ['cnu.ac.kr'],
  '충북대학교': ['chungbuk.ac.kr', 'cbnu.ac.kr'],
  '케이씨대학교': ['kcu.ac.kr'],
  '평택대학교': ['ptu.ac.kr'],  // ptu.ac.kr 등록인 「평댁대학교」
  '포항공과대학교': ['postech.ac.kr'],  // postech.ac.kr 등록인 「(학)포항공과대학교」
  '한경국립대학교': ['hknu.ac.kr'],  // hknu.ac.kr 등록인 「한경대학교」
  '한국과학기술원': ['kaist.ac.kr'],
  '한국교원대학교': ['knue.ac.kr'],
  '한국교통대학교': ['ut.ac.kr'],
  '한국기술교육대학교': ['koreatech.ac.kr', 'kut.ac.kr'],
  '한국방송통신대학교': ['knou.ac.kr'],
  '한국예술종합학교': ['karts.ac.kr'],
  '한국외국어대학교': ['hufs.ac.kr'],
  '한국체육대학교': ['knsu.ac.kr'],
  '한국항공대학교': ['kau.ac.kr'],
  '한국해양대학교': ['kmou.ac.kr'],
  '한남대학교': ['hannam.ac.kr'],
  '한라대학교': ['halla.ac.kr'],
  '한림대학교': ['hallym.ac.kr'],
  '한밭대학교': ['hanbat.ac.kr'],
  '한성대학교': ['hansung.ac.kr'],
  '한신대학교': ['hs.ac.kr'],
  '한양대학교': ['hanyang.ac.kr'],
  '한양여자대학교': ['hywoman.ac.kr'],
  '협성대학교': ['uhs.ac.kr'],
  '호남대학교': ['honam.ac.kr'],
  '홍익대학교': ['hongik.ac.kr'],
}

const compact = (v) => String(v || '').replace(/\s+/g, '')

/** 「광운대」 처럼 줄여 적은 이름도 같은 학교로 봅니다 */
function schoolKey(name) {
  const key = compact(name)
  if (SCHOOL_DOMAINS[key]) return key
  if (key.endsWith('대') && SCHOOL_DOMAINS[`${key}학교`]) return `${key}학교`
  return ''
}

/** 이 학교의 메일 도메인들. 표에 없는 학교면 `null` */
export function domainsOfSchool(name) {
  const key = schoolKey(name)
  return key ? SCHOOL_DOMAINS[key] : null
}

const DOMAIN_OWNERS = new Map()
for (const [school, domains] of Object.entries(SCHOOL_DOMAINS)) {
  for (const d of domains) {
    if (!DOMAIN_OWNERS.has(d)) DOMAIN_OWNERS.set(d, [])
    DOMAIN_OWNERS.get(d).push(school)
  }
}

/** 이 도메인을 쓰는 학교들. 표에 없는 도메인이면 빈 배열 */
export function schoolsOfDomain(domain) {
  return DOMAIN_OWNERS.get(baseDomain(domain)) || []
}

/**
 * 메일 도메인에서 학교 도메인만 남깁니다.
 * `m.kw.ac.kr` 도 `g.skku.edu` 도 학교가 내준 주소라 뒤쪽만 봅니다.
 */
export function baseDomain(domain) {
  const parts = String(domain || '').toLowerCase().split('.').filter(Boolean)
  if (parts.length >= 3 && parts.slice(-2).join('.') === 'ac.kr') return parts.slice(-3).join('.')
  if (parts.length >= 2 && parts[parts.length - 1] === 'edu') return parts.slice(-2).join('.')
  return parts.join('.')
}

/** 학교 메일로 볼 수 있는 주소인가. `ac.kr` 이거나, 표에 있는 학교의 `.edu` */
export function isSchoolDomain(domain) {
  const base = baseDomain(domain)
  return /^[a-z0-9-]+\.ac\.kr$/.test(base) || DOMAIN_OWNERS.has(base)
}

/**
 * 등록인 이름과 학교 이름이 같은 학교를 가리키는가.
 *
 * 등록인은 「(학)단국대학교」 「건국대」 「국립대학법인 ...」 처럼 적혀
 * 있습니다. 앞에 붙은 법인 표시를 떼고, 한쪽이 다른 쪽으로 시작하면
 * 같은 학교로 봅니다. 옛 교명으로 등록된 곳은 여기서 안 맞습니다. 그런
 * 학교는 위 표에 손으로 넣습니다.
 */
export function sameSchool(school, registrant) {
  const strip = (v) =>
    compact(v).replace(/^\((학|재|주)\)/, '').replace(/^(학교법인|국립대학법인|재단법인|국립)/, '')
  const a = strip(school)
  const b = strip(registrant)
  if (a.length < 3 || b.length < 3) return false
  return a === b || a.startsWith(b) || b.startsWith(a)
}

/**
 * `.ac.kr` 도메인의 등록인을 KISA WHOIS 에 묻습니다. 못 물으면 `null`.
 *
 * 시험에서는 밖으로 나가지 않습니다 (`BANDY_WHOIS=off`).
 */
export function registrantOf(domain, { timeoutMs = 4000 } = {}) {
  const base = baseDomain(domain)
  if (process.env.BANDY_WHOIS === 'off') return Promise.resolve(null)
  if (!/^[a-z0-9-]+\.ac\.kr$/.test(base)) return Promise.resolve(null)
  return new Promise((resolve) => {
    let text = ''
    let done = false
    const finish = (value) => {
      if (done) return
      done = true
      socket.destroy()
      resolve(value)
    }
    const socket = net.createConnection({ host: 'whois.kisa.or.kr', port: 43 })
    socket.setTimeout(timeoutMs, () => finish(null))
    socket.on('connect', () => socket.write(`${base}\r\n`))
    socket.on('data', (chunk) => {
      text += chunk.toString('utf8')
      if (text.length > 20000) finish(null)
    })
    socket.on('error', () => finish(null))
    socket.on('end', () => {
      const hit = text.match(/^등록인\s*:\s*(.+)$/m)
      finish(hit ? hit[1].trim() : null)
    })
  })
}

/**
 * 이 메일 주소로 이 학교를 인증해도 되는가.
 *
 * - `ok`        맞는 학교 메일
 * - `mismatch`  다른 학교 메일이거나, 등록인이 그 학교가 아님.
 *               `expected` 에 그 학교의 도메인을 담습니다 (알 때만)
 * - `unknown`   표에도 없고 등록인도 확인하지 못함
 */
export async function checkSchoolMail(school, domain) {
  const base = baseDomain(domain)
  const known = domainsOfSchool(school)
  if (known) {
    return known.includes(base) ? { result: 'ok' } : { result: 'mismatch', expected: known }
  }
  // 표에 없는 학교인데, 메일은 표에 있는 다른 학교 것
  if (schoolsOfDomain(base).length > 0) return { result: 'mismatch', expected: [] }

  const registrant = await registrantOf(base)
  if (!registrant) return { result: 'unknown' }
  return sameSchool(school, registrant) ? { result: 'ok' } : { result: 'mismatch', expected: [] }
}
