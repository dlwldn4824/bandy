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

export const USERS_COLLECTION = 'users'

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
export async function touchUser(db, { id, nickname, profileImage }) {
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
    }
    await ref.set(fresh)
    return fresh
  }

  const saved = snap.data() || {}

  /*
    사진만 따라갑니다. 카카오에서 사진을 바꾸면 여기도 바뀌는 게 맞고,
    이름과 달리 사람이 이 앱에서 따로 적는 칸이 아닙니다.
  */
  const patch = { updatedAt: now }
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

  // 한 번도 이름이 없던 줄에만 로그인이 준 이름을 넣습니다
  if (!saved.nickname && nickname) patch.nickname = text(nickname, 40)

  if (Object.keys(patch).length > 1) await ref.update(patch)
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
  if (body.who !== undefined) patch.who = text(body.who, 20)
  if (body.school !== undefined) patch.school = text(body.school, 60)
  if (body.department !== undefined) patch.department = text(body.department, 60)
  if (body.onboarded !== undefined) patch.onboarded = !!body.onboarded
  if (body.email !== undefined) patch.email = text(body.email, 120).toLowerCase()
  if (body.phone !== undefined) patch.phone = digits(body.phone, 11)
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
