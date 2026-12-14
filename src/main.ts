import 'dotenv/config';
import { timingSafeEqual } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';

async function bootstrap() {
  const token = process.env.WALLET_API_TOKEN;
  if (
    !token &&
    process.env.NODE_ENV === 'production' &&
    process.env.WALLET_DEMO !== 'true'
  ) {
    throw new Error('WALLET_API_TOKEN is required in production');
  }
  const app = await NestFactory.create(AppModule);
  app.enableShutdownHooks();
  if (token) {
    const expected = Buffer.from('Bearer ' + token);
    app.use((req: IncomingMessage, res: ServerResponse, next: () => void) => {
      if (req.url === '/health' && req.method === 'GET') return next();
      const actual = Buffer.from(req.headers.authorization ?? '');
      if (
        actual.length !== expected.length ||
        !timingSafeEqual(expected, actual)
      ) {
        res.writeHead(401, { 'WWW-Authenticate': 'Bearer' }).end();
        return;
      }
      next();
    });
  } else {
    Logger.warn('Demo mode: wallet operations are unauthenticated.');
  }
  await app.listen(
    Number(process.env.PORT ?? 3917),
    process.env.HOST ?? '127.0.0.1',
  );
  Logger.log(
    `Listening at ${await app.getUrl()} after ${Math.round(process.uptime() * 1000)} ms`,
  );
}

await bootstrap();
