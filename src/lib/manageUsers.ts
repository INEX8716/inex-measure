import { FunctionsHttpError } from '@supabase/supabase-js'
import { supabase } from './supabase.ts'
import type { Role } from '../types/profile.ts'

export type ManageUsersAction = 'create' | 'update' | 'reset_password' | 'toggle_active'

export type ManageUsersRequest =
  | {
      action: 'create'
      loginId: string
      password: string
      name: string
      role: Role
      phone?: string
    }
  | {
      action: 'update'
      userId: string
      name: string
      role: Role
      phone?: string
      password?: string
    }
  | {
      action: 'reset_password'
      userId: string
      password?: string
    }
  | {
      action: 'toggle_active'
      userId: string
    }

export async function manageUsers(body: ManageUsersRequest): Promise<void> {
  if (!supabase) throw new Error('Supabase 환경변수가 없습니다.')

  const { data, error } = await supabase.functions.invoke('manage-users', { body })
  if (error) {
    let message = error.message
    if (error instanceof FunctionsHttpError) {
      try {
        const payload = (await error.context.json()) as { error?: string }
        if (payload?.error) message = payload.error
      } catch {
        message = '사용자 관리 요청에 실패했습니다.'
      }
    }
    throw new Error(message)
  }

  if (data && typeof data === 'object' && 'error' in data && data.error) {
    throw new Error(String(data.error))
  }
}
