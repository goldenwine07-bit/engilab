import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import type { NotificationItem, NotificationsResponse } from '@engilab/shared'
import { all, get, run, type Db } from '../db.js'
import { getAccount, notFound, parse } from '../http.js'

interface NotificationRow {
  id: string
  title: string
  body: string
  type: string
  link: string | null
  readAt: string | null
  createdAt: string
}

const NOTIFICATION_SELECT = `
  SELECT id, title, body, type, link, read_at AS readAt, created_at AS createdAt
  FROM notifications
`

export function registerNotificationRoutes(app: FastifyInstance, db: Db): void {
  app.get('/api/notifications', { preHandler: [app.authenticate] }, async (request): Promise<NotificationsResponse> => {
    const account = getAccount(request)
    const items = all<NotificationRow>(
      db,
      `${NOTIFICATION_SELECT} WHERE user_id = ? ORDER BY created_at DESC LIMIT 50`,
      account.id,
    )
    const unread = get<{ count: number }>(
      db,
      'SELECT COUNT(*) AS count FROM notifications WHERE user_id = ? AND read_at IS NULL',
      account.id,
    )
    return { items, unreadCount: Number(unread?.count ?? 0) }
  })

  app.post('/api/notifications/read-all', { preHandler: [app.authenticate] }, async (request) => {
    const account = getAccount(request)
    run(
      db,
      "UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL",
      new Date().toISOString(),
      account.id,
    )
    return { message: 'Todas as notificações foram marcadas como lidas.' }
  })

  app.patch('/api/notifications/:id/read', { preHandler: [app.authenticate] }, async (request): Promise<NotificationItem> => {
    const account = getAccount(request)
    const { id } = parse(z.object({ id: z.string().min(1) }), request.params)
    const existing = get<NotificationItem>(
      db,
      `${NOTIFICATION_SELECT} WHERE id = ? AND user_id = ?`,
      id,
      account.id,
    )
    if (!existing) throw notFound('Notificação não encontrada.')
    if (!existing.readAt) {
      run(db, 'UPDATE notifications SET read_at = ? WHERE id = ? AND user_id = ?', new Date().toISOString(), id, account.id)
    }
    const updated = get<NotificationItem>(
      db,
      `${NOTIFICATION_SELECT} WHERE id = ? AND user_id = ?`,
      id,
      account.id,
    )
    return updated ?? existing
  })
}
