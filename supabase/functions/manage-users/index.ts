import { createClient } from 'jsr:@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const LOGIN_ID_PATTERN = /^[a-z0-9_-]{3,20}$/
// 앱의 src/utils/password.ts와 같은 기준
const COMMON_PASSWORDS = ['12345678', '123456789', '1234567890', '11111111', '00000000', 'password', 'qwer1234', 'abcd1234', 'inex1234']
const ROLES = ['SUPER_ADMIN', 'OFFICE', 'FIELD'] as const

type Role = (typeof ROLES)[number]

type ProfileRow = {
  id: string
  login_id: string
  name: string
  role: Role
  phone: string | null
  active: boolean
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}

function passwordProblem(password: string, loginId: string): string | null {
  if (password.length < 8) return '비밀번호는 8자 이상이어야 합니다.'
  const lower = password.toLowerCase()
  if (COMMON_PASSWORDS.includes(lower) || /^(.)\1+$/.test(password) || lower.includes(loginId)) {
    return '추측하기 쉬운 비밀번호입니다.'
  }
  return null
}

function isRole(value: unknown): value is Role {
  return typeof value === 'string' && (ROLES as readonly string[]).includes(value)
}

function normalizeLoginId(value: unknown): string {
  return typeof value === 'string' ? value.trim().toLowerCase() : ''
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json({ error: 'POST만 허용됩니다.' }, 405)

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
  if (!supabaseUrl || !anonKey || !serviceKey) {
    return json({ error: '서버 환경변수가 설정되지 않았습니다.' }, 500)
  }

  const authHeader = req.headers.get('Authorization') ?? ''
  if (!authHeader.toLowerCase().startsWith('bearer ')) {
    return json({ error: '인증이 필요합니다.' }, 401)
  }

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { data: userData, error: userError } = await userClient.auth.getUser()
  if (userError || !userData.user) return json({ error: '인증이 필요합니다.' }, 401)

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  const { data: caller, error: callerError } = await admin
    .from('profiles')
    .select('id, role, active')
    .eq('id', userData.user.id)
    .maybeSingle()

  if (callerError || !caller || caller.role !== 'SUPER_ADMIN' || caller.active !== true) {
    return json({ error: '총괄 관리자만 사용할 수 있습니다.' }, 403)
  }

  let body: Record<string, unknown>
  try {
    body = await req.json()
  } catch {
    return json({ error: '요청 본문이 올바르지 않습니다.' }, 400)
  }

  const action = body.action
  if (action !== 'create' && action !== 'update' && action !== 'reset_password' && action !== 'toggle_active') {
    return json({ error: '지원하지 않는 action입니다.' }, 400)
  }

  try {
    if (action === 'create') return await createUser(admin, body)
    if (action === 'update') return await updateUser(admin, caller.id, body)
    if (action === 'reset_password') return await resetPassword(admin, body)
    return await toggleActive(admin, caller.id, body)
  } catch (error) {
    const message = error instanceof Error ? error.message : '처리에 실패했습니다.'
    return json({ error: message }, 400)
  }
})

async function createUser(
  admin: ReturnType<typeof createClient>,
  body: Record<string, unknown>,
): Promise<Response> {
  const loginId = normalizeLoginId(body.loginId)
  const password = typeof body.password === 'string' ? body.password : ''
  const name = typeof body.name === 'string' ? body.name.trim() : ''
  const phone = typeof body.phone === 'string' ? body.phone.trim() : ''
  const role = body.role

  if (!LOGIN_ID_PATTERN.test(loginId)) {
    return json({ error: '아이디는 영문 소문자·숫자·(_,-) 조합 3~20자입니다.' }, 400)
  }
  const problem = passwordProblem(password, loginId)
  if (problem) return json({ error: problem }, 400)
  if (!name) return json({ error: '사용자 이름을 입력해 주세요.' }, 400)
  if (!isRole(role)) return json({ error: '역할이 올바르지 않습니다.' }, 400)

  const email = `${loginId}@inex.local`
  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { login_id: loginId, name },
  })

  if (createError || !created.user) {
    const message = /already|registered|exists/i.test(createError?.message ?? '')
      ? `이미 사용 중인 아이디('${loginId}')입니다.`
      : '아이디 발급에 실패했습니다.'
    return json({ error: message }, 400)
  }

  const { data: profile, error: insertError } = await admin
    .from('profiles')
    .insert({
      id: created.user.id,
      login_id: loginId,
      name,
      role,
      phone: phone || null,
      active: true,
      must_change_password: true,
    })
    .select('id, login_id, name, role, phone, active, created_at')
    .single()

  if (insertError) {
    await admin.auth.admin.deleteUser(created.user.id)
    const duplicate = insertError.code === '23505'
    return json(
      { error: duplicate ? `이미 사용 중인 아이디('${loginId}')입니다.` : '프로필 저장에 실패했습니다.' },
      400,
    )
  }

  return json({ ok: true, profile })
}

async function updateUser(
  admin: ReturnType<typeof createClient>,
  callerId: string,
  body: Record<string, unknown>,
): Promise<Response> {
  const userId = typeof body.userId === 'string' ? body.userId : ''
  const name = typeof body.name === 'string' ? body.name.trim() : ''
  const phone = typeof body.phone === 'string' ? body.phone.trim() : ''
  const password = typeof body.password === 'string' ? body.password : ''
  const role = body.role

  if (!userId) return json({ error: '대상 사용자가 없습니다.' }, 400)
  if (!name) return json({ error: '사용자 이름을 입력해 주세요.' }, 400)
  if (!isRole(role)) return json({ error: '역할이 올바르지 않습니다.' }, 400)

  const target = await loadProfile(admin, userId)
  if (!target) return json({ error: '대상 사용자를 찾을 수 없습니다.' }, 404)
  const problem = password ? passwordProblem(password, target.login_id) : null
  if (problem) return json({ error: problem }, 400)
  if (target.id === callerId && role !== 'SUPER_ADMIN') {
    return json({ error: '자신의 총괄 관리자 권한은 해제할 수 없습니다.' }, 400)
  }
  if (target.role === 'SUPER_ADMIN' && target.active && role !== 'SUPER_ADMIN') {
    const others = await countOtherActiveAdmins(admin, target.id)
    if (others === 0) return json({ error: '최소 1명의 활성 총괄 관리자가 유지되어야 합니다.' }, 400)
  }

  if (password) {
    const { error: passwordError } = await admin.auth.admin.updateUserById(userId, { password })
    if (passwordError) return json({ error: '비밀번호 변경에 실패했습니다.' }, 400)
  }

  const { data: profile, error: updateError } = await admin
    .from('profiles')
    .update({ name, role, phone: phone || null, ...(password && userId !== callerId ? { must_change_password: true } : {}) })
    .eq('id', userId)
    .select('id, login_id, name, role, phone, active, created_at')
    .single()

  if (updateError) return json({ error: '프로필 수정에 실패했습니다.' }, 400)
  return json({ ok: true, profile })
}

async function resetPassword(
  admin: ReturnType<typeof createClient>,
  body: Record<string, unknown>,
): Promise<Response> {
  const userId = typeof body.userId === 'string' ? body.userId : ''
  const password = typeof body.password === 'string' ? body.password : ''
  if (!userId) return json({ error: '대상 사용자가 없습니다.' }, 400)

  const target = await loadProfile(admin, userId)
  if (!target) return json({ error: '대상 사용자를 찾을 수 없습니다.' }, 404)
  const problem = passwordProblem(password, target.login_id)
  if (problem) return json({ error: problem }, 400)

  const { error } = await admin.auth.admin.updateUserById(userId, { password })
  if (error) return json({ error: '비밀번호 초기화에 실패했습니다.' }, 400)
  const { error: flagError } = await admin.from('profiles').update({ must_change_password: true }).eq('id', userId)
  if (flagError) return json({ error: '비밀번호는 바뀌었지만 변경 요구를 설정하지 못했습니다.' }, 400)
  return json({ ok: true, userId })
}

async function toggleActive(
  admin: ReturnType<typeof createClient>,
  callerId: string,
  body: Record<string, unknown>,
): Promise<Response> {
  const userId = typeof body.userId === 'string' ? body.userId : ''
  if (!userId) return json({ error: '대상 사용자가 없습니다.' }, 400)
  if (userId === callerId) return json({ error: '자신의 계정은 사용 정지할 수 없습니다.' }, 400)

  const target = await loadProfile(admin, userId)
  if (!target) return json({ error: '대상 사용자를 찾을 수 없습니다.' }, 404)

  const nextActive = !target.active
  if (target.active && target.role === 'SUPER_ADMIN') {
    const others = await countOtherActiveAdmins(admin, target.id)
    if (others === 0) return json({ error: '최소 1명의 활성 총괄 관리자가 유지되어야 합니다.' }, 400)
  }

  const { data: profile, error } = await admin
    .from('profiles')
    .update({ active: nextActive })
    .eq('id', userId)
    .select('id, login_id, name, role, phone, active, created_at')
    .single()

  if (error) return json({ error: '계정 상태 변경에 실패했습니다.' }, 400)
  return json({ ok: true, profile })
}

async function loadProfile(
  admin: ReturnType<typeof createClient>,
  userId: string,
): Promise<ProfileRow | null> {
  const { data, error } = await admin
    .from('profiles')
    .select('id, login_id, name, role, phone, active')
    .eq('id', userId)
    .maybeSingle()
  if (error || !data || !isRole(data.role)) return null
  return data as ProfileRow
}

async function countOtherActiveAdmins(
  admin: ReturnType<typeof createClient>,
  userId: string,
): Promise<number> {
  const { count, error } = await admin
    .from('profiles')
    .select('id', { count: 'exact', head: true })
    .eq('role', 'SUPER_ADMIN')
    .eq('active', true)
    .neq('id', userId)
  if (error) throw new Error('관리자 계정 확인에 실패했습니다.')
  return count ?? 0
}
