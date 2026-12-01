import 'reflect-metadata'
import { NestFactory } from '@nestjs/core'
import { AppModule } from './app.js'
import { configure } from './bootstrap.js'
import { readConfig } from './config.js'

const config = readConfig()
const app = await NestFactory.create(AppModule, {
  bodyParser: false,
  abortOnError: false,
})
configure(app)
await app.listen(config.PORT, '0.0.0.0')
