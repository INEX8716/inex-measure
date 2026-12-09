import { useEffect, useState } from 'react'
import { sb } from './supabase.ts'

export type FieldUser = { id: string; name: string; loginId: string; active: boolean }

let cache: FieldUser[] | null = null

/** 현장 담당자로 지정할 수 있는 실측자 목록 (사무실·관리자만 조회됨). 불러오기 전이나 실패하면 null. */
export function useFieldUsers(): FieldUser[] | null {
  const [users, setUsers] = useState(cache)
  useEffect(() => {
    let active = true
    void sb()
      .from('profiles')
      .select('id, name, login_id, active')
      .eq('role', 'FIELD')
      .order('name')
      .then(({ data, error }) => {
        if (error) return
        cache = data.map((p) => ({ id: p.id, name: p.name, loginId: p.login_id, active: p.active }))
        if (active) setUsers(cache)
      })
    return () => {
      active = false
    }
  }, [])
  return users
}

export function assigneeNames(ids: string[] | undefined, users: FieldUser[] | null): string[] {
  return (ids ?? []).flatMap((id) => users?.find((u) => u.id === id)?.name ?? [])
}
