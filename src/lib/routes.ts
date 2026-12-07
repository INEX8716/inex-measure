import type { Role } from '../types/profile.ts'

export type AppRoute =
  | { name: 'field'; siteId?: string }
  | { name: 'office-board' }
  | { name: 'office-detail'; siteId: string }
  | { name: 'user-admin' }

export function defaultRoute(role: Role): AppRoute {
  if (role === 'FIELD') return { name: 'field' }
  return { name: 'office-board' }
}

export function canAccess(role: Role, route: AppRoute): boolean {
  if (role === 'SUPER_ADMIN') return true
  if (role === 'OFFICE') {
    return route.name === 'office-board' || route.name === 'office-detail'
  }
  return route.name === 'field'
}

export function routeToHash(route: AppRoute): string {
  switch (route.name) {
    case 'field':
      return route.siteId ? `#/field/${route.siteId}` : '#/field'
    case 'office-board':
      return '#/office'
    case 'office-detail':
      return `#/office/site/${route.siteId}`
    case 'user-admin':
      return '#/admin/users'
  }
}

export function hashToRoute(hash: string): AppRoute | null {
  const path = (hash.replace(/^#/, '') || '/').replace(/\/+$/, '') || '/'
  const site = path.match(/^\/(field|office\/site)\/([0-9a-f-]{36})$/)
  if (site) return site[1] === 'field' ? { name: 'field', siteId: site[2] } : { name: 'office-detail', siteId: site[2] }
  switch (path) {
    case '/field':
      return { name: 'field' }
    case '/office':
      return { name: 'office-board' }
    case '/admin/users':
      return { name: 'user-admin' }
    default:
      return null
  }
}

export function resolveRoute(role: Role, hash: string): AppRoute {
  const parsed = hashToRoute(hash)
  if (parsed && canAccess(role, parsed)) return parsed
  return defaultRoute(role)
}
