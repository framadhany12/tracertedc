import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

// Proses kedua saat REDIS_URL terisi: memproses antrean BullMQ dan job terjadwal, tanpa membuka port HTTP.
process.env.PROCESS_ROLE = 'worker';

async function bootstrap() {
  const app = await NestFactory.createApplicationContext(AppModule);
  app.enableShutdownHooks();
}

bootstrap();
