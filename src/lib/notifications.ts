import { useEffect, useState } from 'react'
import { sb } from './supabase.ts'
import { syncNow } from './sync.ts'
import { toast, toastError } from './toast.ts'
import type { Notification } from '../types/measure.ts'

/** 사무실용 접수 알림. 새 실측이 들어오면 새로고침 없이 토스트와 배지를 띄운다. */
export function useNotifications(enabled: boolean) {
  const [items, setItems] = useState<Notification[]>([])

  useEffect(() => {
    if (!enabled) return
    let active = true
    const load = async () => {
      const { data, error } = await sb().from('notifications').select('*').order('created_at', { ascending: false }).limit(50)
      if (active && !error) setItems(data as Notification[])
    }
    const channel = sb()
      .channel('notifications')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications' }, ({ new: row }) => {
        const n = row as Notification
        setItems((list) => (list.some((x) => x.id === n.id) ? list : [n, ...list]))
        toast(`🔔 ${n.message}`, 'success')
        void syncNow('full')
      })
      // 연결·재연결될 때마다 다시 읽어 끊긴 동안의 알림을 놓치지 않는다
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') void load()
      })
    void load()
    return () => {
      active = false
      void sb().removeChannel(channel)
    }
  }, [enabled])

  async function markRead(ids: string[]) {
    if (!ids.length) return
    const { error } = await sb().from('notifications').update({ is_read: true }).in('id', ids)
    if (error) return toastError(new Error('읽음 처리에 실패했습니다.'))
    setItems((list) => list.map((n) => (ids.includes(n.id) ? { ...n, is_read: true } : n)))
  }

  return { items, unread: items.filter((n) => !n.is_read), markRead }
}

export type NotificationsApi = ReturnType<typeof useNotifications>
