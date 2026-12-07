import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

export const supabaseConfigError =
  url && anonKey
    ? null
    : 'Supabase 환경변수가 없습니다. VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY를 설정하세요.'

export const supabase: SupabaseClient | null =
  url && anonKey
    ? createClient(url, anonKey, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: false,
        },
      })
    : null

export function sb(): SupabaseClient {
  if (!supabase) throw new Error('Supabase 환경변수가 없습니다.')
  return supabase
}

/** RPC 호출. 실패하면 사용자에게 보여줄 수 있는 메시지로 던진다. */
export async function callRpc<T>(name: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await sb().rpc(name, args)
  if (error) {
    const offline = !navigator.onLine || /fetch|network/i.test(error.message)
    throw new Error(offline ? '인터넷 연결을 확인해 주세요.' : error.message)
  }
  return data as T
}
