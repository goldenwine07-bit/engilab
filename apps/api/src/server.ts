import { buildApp } from './app.js'
import { loadConfig } from './config.js'
import { DEMO_PASSWORD } from './seed.js'

async function main(): Promise<void> {
  const config = loadConfig()
  if (config.nodeEnv === 'production' && config.jwtSecret === 'engilab-dev-secret-altere-em-producao') {
    console.warn('[aviso] JWT_SECRET não foi definido; a usar o segredo de desenvolvimento.')
  }
  if (!config.databaseUrl) {
    throw new Error('DATABASE_URL não está definido. Configure a ligação PostgreSQL/Neon em .env.local.')
  }

  const { app, mailer } = await buildApp({
    databaseUrl: config.databaseUrl,
    jwtSecret: config.jwtSecret,
    logger: true,
    serveWeb: true,
    webDist: config.webDist,
    exposeResetTokens: config.exposeResetTokens,
    seed: config.seedOnStart,
    corsOrigin: config.corsOrigin,
    appUrl: config.appUrl,
    mail: config.mail,
  })

  try {
    await app.listen({ port: config.port, host: config.host })
  } catch (error) {
    app.log.error(error)
    process.exit(1)
  }

  app.log.info(`EngiLab API disponível em http://localhost:${config.port}`)
  app.log.info('Base de dados: PostgreSQL (Neon)')
  app.log.info(`Aplicação web: ${config.webDist}`)
  app.log.info(`Transporte de e-mail: ${mailer.provider}`)
  app.log.info(
    `Contas de demonstração (palavra-passe: ${DEMO_PASSWORD}): admin@uem.ac.mz, docente@uem.ac.mz, estudante@uem.ac.mz`,
  )

  let closing = false
  const shutdown = async (signal: string): Promise<void> => {
    if (closing) return
    closing = true
    app.log.info(`A encerrar servidor (${signal})...`)
    try {
      await app.close()
    } finally {
      process.exit(0)
    }
  }
  process.on('SIGINT', () => void shutdown('SIGINT'))
  process.on('SIGTERM', () => void shutdown('SIGTERM'))
}

main().catch((error) => {
  console.error('Falha ao iniciar o servidor:', error)
  process.exit(1)
})
