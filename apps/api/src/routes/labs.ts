import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { getLab, LABS } from '@engilab/shared'
import { notFound, parse } from '../http.js'

export function registerLabRoutes(app: FastifyInstance): void {
  app.get('/api/labs', async () => LABS)

  app.get('/api/labs/:id', async (request) => {
    const { id } = parse(z.object({ id: z.string().min(1) }), request.params)
    const lab = getLab(id)
    if (!lab) throw notFound('Laboratório não encontrado.')
    return lab
  })
}
