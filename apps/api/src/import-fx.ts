import 'reflect-metadata'
import { readConfig } from './config.js'
import { Database } from './infra.js'
import { importEcbRates } from './profit-fx.js'

const db = new Database(readConfig())
try {
  const result = await importEcbRates(db)
  console.log('ECB rate records added:', result.count)
} finally {
  await db.$disconnect()
}
