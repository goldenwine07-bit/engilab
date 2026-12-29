import { loadConfig } from './config.js'
import { clearAllTables, migrate, openDatabase } from './db.js'
import { DEMO_CREDENTIALS, DEMO_PASSWORD, seedDemoData } from './seed.js'

const config = loadConfig()
const reset = process.argv.includes('--reset')
const db = openDatabase(config.dbPath)
migrate(db)

if (reset) {
  clearAllTables(db)
}

const inserted = seedDemoData(db)
db.close()

console.log(`Base de dados: ${config.dbPath}`)
if (inserted) {
  console.log('Dados de demonstração inseridos com sucesso.')
} else if (reset) {
  console.log('Base de dados limpa e dados de demonstração inseridos.')
} else {
  console.log('A base de dados já contém utilizadores; nada foi alterado. Use --reset para recriar os dados de demonstração.')
}

console.log(`\nPalavra-passe de todas as contas de demonstração: ${DEMO_PASSWORD}`)
for (const credential of DEMO_CREDENTIALS) {
  console.log(`  - ${credential.role}: ${credential.email}`)
}
