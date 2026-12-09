export const ROLES = ['SUPER_ADMIN', 'OFFICE', 'FIELD'] as const

export type Role = (typeof ROLES)[number]

export type Profile = {
  id: string
  loginId: string
  name: string
  role: Role
  phone: string
  active: boolean
  createdAt: string
  mustChangePassword?: boolean
}

export type ProfileRow = {
  id: string
  login_id: string
  name: string
  role: string
  phone: string | null
  active: boolean
  created_at: string
  must_change_password?: boolean
}

export function isRole(value: string): value is Role {
  return (ROLES as readonly string[]).includes(value)
}

export function toProfile(row: ProfileRow): Profile | null {
  if (!isRole(row.role)) return null
  return {
    id: row.id,
    loginId: row.login_id,
    name: row.name,
    role: row.role,
    phone: row.phone ?? '',
    active: row.active,
    createdAt: row.created_at,
    mustChangePassword: row.must_change_password ?? false,
  }
}

export const ROLE_META: Record<
  Role,
  { label: string; short: string; badgeCls: string }
> = {
  SUPER_ADMIN: {
    label: '총괄 관리자',
    short: '관리자',
    badgeCls: 'bg-slate-900 text-white border-slate-700',
  },
  OFFICE: {
    label: '사무실 접수원',
    short: '사무실',
    badgeCls: 'bg-emerald-100 text-emerald-900 border-emerald-300',
  },
  FIELD: {
    label: '현장 실측자',
    short: '현장',
    badgeCls: 'bg-indigo-100 text-indigo-900 border-indigo-300',
  },
}
