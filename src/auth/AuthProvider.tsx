import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { loginIdToEmail, normalizeLoginId } from '../lib/loginId.ts'
import { openLocalDb } from '../lib/offlineDb.ts'
import { sb } from '../lib/supabase.ts'
import { passwordProblem } from '../utils/password.ts'
import { toProfile, type Profile, type ProfileRow } from '../types/profile.ts'

const INACTIVE_ACCOUNT_ERROR = '사용 중지된 계정'
const PROFILE_CACHE_KEY = 'inex_profile'
const SESSION_CHECK_MS = 6000

type AuthContextValue = {
  profile: Profile | null
  loading: boolean
  login: (loginId: string, password: string) => Promise<void>
  logout: () => Promise<void>
  /** current를 주면 현재 비밀번호가 맞는지 먼저 확인한다 */
  changePassword: (next: string, current?: string) => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

/** 통신 음영 구역에서 앱을 다시 켜도 작업을 이어가도록 마지막 프로필을 보관한다 (서버 권한은 RLS가 별도로 검사) */
function readCachedProfile(): Profile | null {
  try {
    return JSON.parse(localStorage.getItem(PROFILE_CACHE_KEY) ?? 'null') as Profile | null
  } catch {
    return null
  }
}

/** 조회 성공: Profile 또는 null(없는 계정). 통신 실패 등은 throw. */
async function fetchOwnProfile(userId: string): Promise<Profile | null> {
  const { data, error } = await sb()
    .from('profiles')
    .select('*')
    .eq('id', userId)
    .maybeSingle()

  if (error) throw new Error('계정 정보를 불러오지 못했습니다.')
  return data ? toProfile(data as ProfileRow) : null
}

function mapLoginError(message: string): string {
  if (/invalid login credentials/i.test(message)) return '아이디 또는 비밀번호가 올바르지 않습니다.'
  if (/fetch|network/i.test(message)) return '인터넷 연결을 확인해 주세요.'
  return '로그인에 실패했습니다. 아이디와 비밀번호를 확인해 주세요.'
}

/** 기기에 남은 로그인 정보를 지운다. 오프라인이라 서버 로그아웃이 실패해도 반드시 지운다. */
async function clearSession(): Promise<void> {
  localStorage.removeItem(PROFILE_CACHE_KEY)
  const { error } = await sb().auth.signOut({ scope: 'local' })
  if (error) {
    for (const key of Object.keys(localStorage)) if (key.startsWith('sb-')) localStorage.removeItem(key)
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [profile, setProfileState] = useState<Profile | null>(null)
  const [loading, setLoading] = useState(true)

  const setProfile = useCallback((next: Profile | null) => {
    if (next) {
      openLocalDb(next.id)
      localStorage.setItem(PROFILE_CACHE_KEY, JSON.stringify(next))
    }
    // 실측 도중 재확인에서 비밀번호 변경 요구가 새로 와도 화면을 바꾸지 않는다. 다음에 앱을 켤 때 묻는다.
    setProfileState((prev) =>
      next && prev?.id === next.id && !prev.mustChangePassword ? { ...next, mustChangePassword: false } : next,
    )
  }, [])

  /** 서버가 '없음/정지'라고 확인한 경우에만 로그아웃시킨다 */
  const establishSession = useCallback(
    async (userId: string) => {
      const next = await fetchOwnProfile(userId)
      if (!next?.active) {
        await clearSession()
        setProfile(null)
        throw new Error(next ? INACTIVE_ACCOUNT_ERROR : '계정 정보를 불러오지 못했습니다.')
      }
      setProfile(next)
    },
    [setProfile],
  )

  useEffect(() => {
    let cancelled = false
    const cached = readCachedProfile()

    const startFromCache = () => {
      if (cancelled) return
      if (cached) setProfile(cached)
      setLoading(false)
    }
    // 신호가 약해 세션 확인이 늦어지면 보관된 프로필로 먼저 시작한다
    const timer = window.setTimeout(startFromCache, cached && !navigator.onLine ? 0 : SESSION_CHECK_MS)

    const verify = async () => {
      const { data, error } = await sb().auth.getSession()
      const userId = data.session?.user.id
      if (!userId) {
        // 토큰 갱신이 통신 문제로 실패한 것뿐이면 로그인 상태를 유지한다
        if (error) startFromCache()
        else {
          clearTimeout(timer)
          localStorage.removeItem(PROFILE_CACHE_KEY)
          if (!cancelled) setLoading(false)
        }
        return
      }
      try {
        await establishSession(userId)
      } catch {
        if (readCachedProfile()?.id === userId && !cancelled) setProfile(readCachedProfile())
      } finally {
        if (!cancelled) setLoading(false)
        clearTimeout(timer)
      }
    }
    void verify()
    const onOnline = () => void verify()
    window.addEventListener('online', onOnline)

    const { data: subscription } = sb().auth.onAuthStateChange((event) => {
      if (event !== 'SIGNED_OUT') return
      localStorage.removeItem(PROFILE_CACHE_KEY)
      setProfile(null)
      setLoading(false)
    })

    return () => {
      cancelled = true
      clearTimeout(timer)
      window.removeEventListener('online', onOnline)
      subscription.subscription.unsubscribe()
    }
  }, [establishSession, setProfile])

  const login = useCallback(
    async (loginId: string, password: string) => {
      const normalized = normalizeLoginId(loginId)
      if (!normalized || normalized.includes('@')) {
        throw new Error('아이디 또는 비밀번호가 올바르지 않습니다.')
      }
      const { data, error } = await sb().auth.signInWithPassword({ email: loginIdToEmail(loginId), password })
      if (error || !data.user) throw new Error(mapLoginError(error?.message ?? ''))
      try {
        await establishSession(data.user.id)
      } catch (sessionError) {
        await clearSession()
        throw sessionError
      }
    },
    [establishSession],
  )

  const logout = useCallback(async () => {
    await clearSession()
    setProfile(null)
  }, [setProfile])

  const changePassword = useCallback(
    async (next: string, current?: string) => {
      if (!profile) return
      const problem = passwordProblem(next, profile.loginId)
      if (problem) throw new Error(problem)
      if (!navigator.onLine) throw new Error('인터넷 연결을 확인해 주세요.')
      if (current !== undefined) {
        const { error } = await sb().auth.signInWithPassword({ email: loginIdToEmail(profile.loginId), password: current })
        if (error) throw new Error(/invalid/i.test(error.message) ? '현재 비밀번호가 올바르지 않습니다.' : mapLoginError(error.message))
      }
      const { error } = await sb().auth.updateUser({ password: next })
      if (error) {
        throw new Error(/different|same/i.test(error.message) ? '지금 쓰는 비밀번호와 다르게 정해 주세요.' : '비밀번호를 바꾸지 못했습니다. 다시 로그인한 뒤 시도해 주세요.')
      }
      const { error: flagError } = await sb().rpc('password_changed')
      if (flagError) console.error(flagError)
      setProfile({ ...profile, mustChangePassword: false })
    },
    [profile, setProfile],
  )

  const value = useMemo(
    () => ({ profile, loading, login, logout, changePassword }),
    [profile, loading, login, logout, changePassword],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth는 AuthProvider 안에서만 사용할 수 있습니다.')
  return context
}
