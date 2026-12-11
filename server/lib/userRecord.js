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
      who: '',
      school: '',
      department: '',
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
  if (profileImage && profileImage !== saved.profileImage) patch.profileImage = profileImage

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

  if (!snap.exists) {
    const fresh = {
      id: uid,
      nickname: '',
      profileImage: '',
      who: '',
      school: '',
      department: '',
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
