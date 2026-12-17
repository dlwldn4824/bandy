/**
 * 사람을 서버에 남깁니다.
 *
 * 그전에는 사람에 대한 것이 **브라우저 안에만** 있었습니다. 이름·학교·학과가
 * localStorage 에 있다가, 기록을 지우거나 다른 기기로 가면 통째로 사라졌습니다.
 * 카카오가 닉네임 동의를 안 받은 계정은 로그인할 때마다 「밴디 사용자」 로
 * 떨어졌고, 고쳐 적어도 다음 로그인에 또 「밴디 사용자」 였습니다.
 *
 * 여기서는 `users` 모음에 한 줄을 둡니다. 문서 이름은 로그인 id 그대로
 * (`kakao_123…`) 라, 같은 계정으로 어느 기기에서 들어와도 같은 줄을 봅니다.
 */

import { looksLikeRealName, looksLikeRealPhone } from './bandyCore.js'

export const USERS_COLLECTION = 'users'

/**
 * 카카오가 준 실명 · 이메일 · 휴대폰 중 **쓸 만한 것만** 고릅니다.
 * 카카오 콘솔에서 그 동의 항목을 켜 두고 사람이 동의했을 때만 옵니다.
 * 휴대폰은 「+82 10-1234-5678」 로 와서 「01012345678」 로 바꿉니다.
 */
function fromKakao({ realName, email, phone } = {}) {
  const out = {}
  const name = text(realName, 20)
  if (name && looksLikeRealName(name)) out.realName = name
  const mail = text(email, 120)
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) out.email = mail
  const tel = digits(phone, 15).replace(/^82/, '0')
  if (looksLikeRealPhone(tel)) out.phone = tel
  return out
}

/** 전화번호에서 숫자만 남깁니다 — 「010-1234-5678」 도 「01012345678」 도 같은 값이 됩니다 */
function digits(value, max) {
  if (typeof value !== 'string') return ''
  return value.replace(/\D/g, '').slice(0, max)
}

/** 글자 칸 다듬기 — 길이를 막고 앞뒤 공백을 떼어 냅니다 */
function text(value, max) {
  if (typeof value !== 'string') return ''
  return value.trim().slice(0, max)
}

/**
 * 로그인할 때 부릅니다.
 *
 * **이미 적어 둔 이름을 로그인이 덮지 않습니다.** 카카오가 주는 이름은
 * 동의 범위에 따라 비거나 「밴디 사용자」 가 되는데, 그걸로 덮으면 사람이
 * 고쳐 적은 이름이 로그인 한 번에 날아갑니다.
 *
 * 돌려주는 것은 **화면에 쓸 값**입니다 — 저장된 것이 있으면 그것, 없으면
 * 카카오가 준 것.
 */
export async function touchUser(db, { id, nickname, profileImage, kakao }) {
  const given = fromKakao(kakao)
  const ref = db.collection(USERS_COLLECTION).doc(id)
  const snap = await ref.get()
  const now = new Date()

  if (!snap.exists) {
    const fresh = {
      id,
      nickname: text(nickname, 40),
      profileImage: profileImage || '',
      /** 사람이 직접 올린 사진인지 — 그러면 로그인이 덮지 않습니다 */
      profileImageOwn: false,
      who: '',
      school: '',
      department: '',
      email: '',
      emailVerifiedAt: null,
      phone: '',
      phoneVerifiedAt: null,
      agreedTermsAt: null,
      agreedPrivacyAt: null,
      onboarded: false,
      createdAt: now,
      updatedAt: now,
      // 로그인 횟수 · 마지막 로그인 — 대시보드(npm run dashboard)에서 봅니다
      loginCount: 1,
      lastLoginAt: now,
      // 카카오가 준 실명 · 이메일 · 휴대폰이 있으면 가입 화면에 미리 채워집니다
      ...given,
    }
    await ref.set(fresh)
    return fresh
  }

  const saved = snap.data() || {}

  /*
    사진만 따라갑니다. 카카오에서 사진을 바꾸면 여기도 바뀌는 게 맞고,
    이름과 달리 사람이 이 앱에서 따로 적는 칸이 아닙니다.
  */
  const patch = { updatedAt: now, loginCount: (Number(saved.loginCount) || 0) + 1, lastLoginAt: now }
  /*
    사진은 **사람이 고른 것이 이깁니다.**

    전에는 로그인할 때마다 카카오 사진으로 덮었습니다. 이름과 달리 사람이
    적는 칸이 아니라고 봤기 때문인데, 이제는 프로필 고치기에서 직접 올릴
    수 있습니다. 그대로 두면 올린 사진이 다음 로그인 한 번에 날아갑니다 —
    이름에서 이미 겪은 자리입니다. 카카오 사진은 아직 안 고른 사람의
    기본값입니다.
  */
  if (!saved.profileImageOwn && profileImage && profileImage !== saved.profileImage) {
    patch.profileImage = profileImage
  }

  // 한 번도 이름이 없던 줄에만 로그인이 준 이름을 넣습니다. 지금 이름이
  // 카카오 기본값(「밴디 사용자」)이면 카카오가 이번에 준 진짜 이름으로 바꿉니다
  const placeholder = String(saved.nickname || '').replace(/\s/g, '') === '밴디사용자'
  const realGiven = nickname && String(nickname).replace(/\s/g, '') !== '밴디사용자'
  if ((!saved.nickname && nickname) || (placeholder && realGiven)) patch.nickname = text(nickname, 40)

  // 비어 있는 칸만 카카오 값으로 채웁니다 — 사람이 적은 것은 덮지 않습니다
  for (const [k, v] of Object.entries(given)) if (!saved[k]) patch[k] = v

  await ref.update(patch)
  return { ...saved, ...patch }
}

/** 지금 저장된 내 줄. 없으면 null */
export async function readUser(db, uid) {
  const snap = await db.collection(USERS_COLLECTION).doc(uid).get()
  return snap.exists ? snap.data() || null : null
}

/**
 * 온보딩이나 프로필 고치기에서 적은 것을 저장합니다.
 *
 * 보낸 적 없는 칸은 건드리지 않습니다. 학과만 고치러 왔다가 학교가
 * 지워지면 안 됩니다. 빈 글자는 「비워 주세요」 입니다 — 학생이었다가
 * 직장인이 되면 학교 칸이 비어야 합니다.
 */
export async function saveUser(db, uid, body) {
  const ref = db.collection(USERS_COLLECTION).doc(uid)
  const snap = await ref.get()
  const now = new Date()

  const patch = { updatedAt: now }
  if (body.nickname !== undefined) patch.nickname = text(body.nickname, 40)
  // 실명 — 동아리 명단에서 닉네임 옆에 보입니다. 닉네임만으로는 누가 누군지 헷갈립니다
  if (body.realName !== undefined) patch.realName = text(body.realName, 20)
  if (body.who !== undefined) patch.who = text(body.who, 20)
  if (body.school !== undefined) patch.school = text(body.school, 60)
  if (body.department !== undefined) patch.department = text(body.department, 60)
  if (body.onboarded !== undefined) patch.onboarded = !!body.onboarded
  if (body.email !== undefined) patch.email = text(body.email, 120).toLowerCase()
  if (body.phone !== undefined) patch.phone = digits(body.phone, 11)
  // 출생연도 — 숫자이고 말이 되는 해만 받습니다
  if (body.birthYear !== undefined) {
    const y = Number(body.birthYear)
    if (Number.isInteger(y) && y >= 1900 && y <= now.getFullYear()) patch.birthYear = y
  }
  /*
    사진은 주소만 받습니다 — 바이트는 `me-image` 가 저장소에 올리고 여기로는
    그 주소가 옵니다. 빈 글자는 「카카오 사진으로 돌아가기」 라, 사람이 고른
    표시도 같이 뗍니다.
  */
  if (body.profileImage !== undefined) {
    const url = text(body.profileImage, 500)
    patch.profileImage = url
    patch.profileImageOwn = Boolean(url)
  }

  /*
    동의한 때를 적습니다.

    전에는 온보딩에서 체크만 받고 **어디에도 안 남겼습니다.** 브라우저
    임시 저장에 있다가 사라졌습니다. 분쟁이 나면 「받았다」 를 보일 수
    있어야 하는 자리입니다.

    때는 **서버 시계**로 적습니다. 브라우저가 보낸 시각은 기기 시계를
    바꾸면 같이 바뀝니다. 그리고 한 번 적힌 것은 다시 안 덮습니다 —
    처음 동의한 때가 남아야 뜻이 있습니다.
  */
  if (body.agreed) {
    const before = snap.exists ? snap.data() || {} : {}
    if (!before.agreedTermsAt) patch.agreedTermsAt = now
    if (!before.agreedPrivacyAt) patch.agreedPrivacyAt = now
  }

  if (!snap.exists) {
    const fresh = {
      id: uid,
      nickname: '',
      realName: '',
      profileImage: '',
      profileImageOwn: false,
      who: '',
      school: '',
      department: '',
      email: '',
      emailVerifiedAt: null,
      phone: '',
      phoneVerifiedAt: null,
      agreedTermsAt: null,
      agreedPrivacyAt: null,
      onboarded: false,
      createdAt: now,
      ...patch,
    }
    await ref.set(fresh)
    return fresh
  }

  await ref.update(patch)
  return { ...(snap.data() || {}), ...patch }
}

/**
 * 로그인한 사람의 메일 주소를 확인합니다.
 *
 * 코드 보내기는 `/api/auth/email/send` 를 그대로 씁니다 — 주소로 여섯
 * 자리를 보내는 일이라 신원과 상관이 없습니다. 맞춰 보는 것도 같은
 * 규칙(`consumeEmailCode`)을 씁니다.
 *
 * 다른 것은 **맞은 뒤에 하는 일**입니다. 로그인 길은 `email:<주소>` 로
 * 서명한 쪽지를 내주는데, 카카오로 들어온 사람이 그 쪽지를 받으면
 * 서버에서 **다른 사람**이 됩니다. 여기서는 쪽지를 안 내주고, 지금
 * 로그인한 줄에 주소와 확인한 때만 적습니다.
 */
export async function verifyMyEmail(db, uid, body) {
  const { consumeEmailCode } = await import('./emailAuthApi.js')
  const out = await consumeEmailCode(db, body.email, body.code)
  if (!out.ok) return { status: out.status, json: { ok: false, error: out.error } }

  const now = new Date()
  const ref = db.collection(USERS_COLLECTION).doc(uid)
  const snap = await ref.get()

  const patch = { email: out.email, emailVerifiedAt: now, updatedAt: now }
  if (snap.exists) await ref.update(patch)
  else await ref.set({ id: uid, nickname: '', createdAt: now, ...patch })

  return { status: 200, json: { ok: true, user: { ...(snap.data() || {}), ...patch } } }
}

/**
 * 번호를 확인하고 그 때를 적습니다.
 *
 * 메일 확인과 같은 모양입니다. 쪽지는 여기서도 안 내줍니다 — 이미 로그인한
 * 사람의 줄에 「확인했다」를 적는 일이고, 로그인 수단을 바꾸는 일이
 * 아닙니다.
 *
 * **이름도 생년월일도 안 받습니다.** 이건 번호 확인이고 본인확인이
 * 아닙니다 (server/lib/phoneAuthApi.js 의 머리말).
 */
export async function verifyMyPhone(db, uid, body) {
  const { consumePhoneCode } = await import('./phoneAuthApi.js')
  const out = await consumePhoneCode(db, body.phone, body.code)
  if (!out.ok) return { status: out.status, json: { ok: false, error: out.error } }

  const now = new Date()
  const ref = db.collection(USERS_COLLECTION).doc(uid)
  const snap = await ref.get()

  const patch = { phone: out.phone, phoneVerifiedAt: now, updatedAt: now }
  if (snap.exists) await ref.update(patch)
  else await ref.set({ id: uid, nickname: '', createdAt: now, ...patch })

  return { status: 200, json: { ok: true, user: { ...(snap.data() || {}), ...patch } } }
}

/**
 * 코드를 보냅니다 — 로그인한 사람의 번호로.
 *
 * 보내는 자리를 따로 둔 까닭: 로그인 전에 열려 있는 입구를 하나 더 만들지
 * 않으려고요. 번호 확인은 이미 들어온 사람이 자기 번호를 확인하는 일이라,
 * 쪽지를 들고 와야 부를 수 있게 했습니다.
 */
export async function sendMyPhoneCode(db, req, body) {
  const { sendPhoneCode } = await import('./phoneAuthApi.js')
  return sendPhoneCode(db, req, body.phone)
}

/* ─────────────────────── 찜한 공연 ─────────────────────── */

/**
 * 찜한 공연을 사람 줄에 같이 둡니다.
 *
 * 찜은 브라우저 안에만 있었습니다. 폰에서 찜해 두고 노트북으로 들어오면
 * 하나도 안 보였고, 브라우저 기록을 지우면 통째로 사라졌습니다.
 *
 * 모음을 따로 만들지 않고 `users` 줄의 `likedShows` 칸에 적습니다. 이 줄은
 * 쪽지에 적힌 uid 로만 열리고 다른 사람에게 내주는 길이 없어서, 남의 찜을
 * 읽거나 고칠 자리가 처음부터 생기지 않습니다. 탈퇴하면 줄과 함께
 * 지워집니다.
 *
 * 순서는 찜한 순서입니다. 새로 찜한 것이 뒤에 붙습니다.
 */

/** 한 사람이 찜할 수 있는 공연 수. 넘는 것은 받지 않습니다 */
export const LIKES_MAX = 300

/**
 * 공연 id 로 볼 수 있는 글자.
 *
 * 공연 id 는 제목을 다듬은 글자에 번호를 붙여 짓습니다(`slugify` ·
 * `randomId`). 그 밖의 글자가 섞인 값은 공연 id 일 수 없으니 저장하지
 * 않습니다. 길이는 공연 쪽이 id 를 자르는 길이(120)와 같습니다.
 */
const SHOW_ID = /^[A-Za-z0-9가-힣._-]{1,120}$/

/** 받은 목록에서 공연 id 로 볼 수 있는 것만, 겹치지 않게 */
function cleanShowIds(list) {
  const seen = new Set()
  for (const value of list) {
    if (typeof value === 'string' && SHOW_ID.test(value)) seen.add(value)
  }
  return [...seen]
}

/** 저장된 줄에서 찜 목록을 꺼냅니다. 칸이 없거나 모양이 틀려도 빈 목록입니다 */
function likesOf(data) {
  const saved = data && Array.isArray(data.likedShows) ? data.likedShows : []
  return cleanShowIds(saved).slice(0, LIKES_MAX)
}

/** 내가 찜한 공연 id 들 */
export async function readLikes(db, uid) {
  const snap = await db.collection(USERS_COLLECTION).doc(uid).get()
  return likesOf(snap.exists ? snap.data() : null)
}

/**
 * 찜을 더하고 뺍니다. 돌려주는 것은 고친 뒤의 전체 목록입니다.
 *
 * 「뒤집기」 로 받지 않고 더할 것과 뺄 것을 따로 받습니다. 연결이 끊겨
 * 같은 요청이 두 번 가도 결과가 같아야 하는데, 뒤집기는 두 번 가면
 * 원래대로 돌아옵니다.
 *
 * 한 번에 여러 개를 받는 까닭은 둘입니다. 로그인하기 전에 기기에 찜해 둔
 * 것을 처음 한 번 올릴 때, 그리고 끊긴 동안 누른 것을 모아서 보낼 때.
 *
 * 상한을 넘는 것은 에러 없이 안 받습니다. 부른 쪽은 돌려받은 목록을
 * 그대로 믿으면 되고, 거기 없는 것은 찜이 안 된 것입니다. `skipped` 는
 * 그렇게 빠진 수입니다 (글자가 틀렸거나 두 번 적힌 id 도 여기 셉니다).
 *
 * 읽고 고쳐 쓰는 사이에 다른 기기의 요청이 끼면 한쪽이 지워지므로
 * 트랜잭션으로 묶습니다.
 */
export async function changeLikes(db, uid, { add, remove }) {
  const adding = cleanShowIds(add)
  const keeping = new Set(adding)
  const removing = new Set(cleanShowIds(remove))
  const ref = db.collection(USERS_COLLECTION).doc(uid)

  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref)
    const before = likesOf(snap.exists ? snap.data() : null)

    // 같은 id 가 양쪽에 다 있으면 더하는 쪽을 따릅니다
    const next = before.filter((id) => !removing.has(id) || keeping.has(id))
    const had = new Set(next)
    let skipped = add.length - adding.length
    for (const id of adding) {
      if (had.has(id)) continue
      if (next.length >= LIKES_MAX) {
        skipped += 1
        continue
      }
      next.push(id)
    }

    const same = next.length === before.length && next.every((id, i) => id === before[i])
    if (!same) {
      const now = new Date()
      const patch = { likedShows: next, likedShowsAt: now }
      /*
        메일로 들어온 사람은 프로필을 저장하기 전까지 줄이 없습니다.
        그때는 메일·번호 확인이 줄을 처음 만들 때와 같은 모양으로 만듭니다.
      */
      await tx.set(ref, snap.exists ? patch : { id: uid, nickname: '', createdAt: now, ...patch }, {
        merge: true,
      })
    }
    return { likes: next, skipped }
  })
}
