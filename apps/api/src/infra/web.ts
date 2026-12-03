import { existsSync } from 'node:fs';
import path from 'node:path';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { NextFunction, Request, Response } from 'express';

// Frontend disajikan dari proses API agar web dan API berbagi satu port (dan satu origin untuk cookie refresh).
const WEB_DIR = process.env.WEB_DIR ? path.resolve(process.env.WEB_DIR) : path.resolve(__dirname, '../../../web');
const isApi = (url: string) => /^\/api(\/|$)/.test(url);

// TS (module commonjs) mengubah import() menjadi require(); Vite perlu dimuat sebagai ESM.
const importEsm = new Function('s', 'return import(s)') as (specifier: string) => Promise<any>;

/** Dev: Vite sebagai middleware (HMR lewat server HTTP yang sama). Produksi (NODE_ENV=production): hasil `vite build`. */
export async function mountWeb(app: NestExpressApplication) {
  if (process.env.NODE_ENV === 'production') return serveBuild(app);

  const { createServer } = await importEsm('vite');
  const vite = await createServer({
    root: WEB_DIR,
    configFile: path.join(WEB_DIR, 'vite.config.ts'),
    appType: 'spa',
    server: { middlewareMode: true, hmr: { server: app.getHttpServer() } },
  });
  // Fallback SPA Vite menulis ulang request ber-Accept */* ke index.html, jadi /api harus dilewatkan lebih dulu.
  app.use((req: Request, res: Response, next: NextFunction) => (isApi(req.originalUrl) ? next() : vite.middlewares(req, res, next)));
}

function serveBuild(app: NestExpressApplication) {
  const dist = path.join(WEB_DIR, 'dist');
  const index = path.join(dist, 'index.html');
  if (!existsSync(index)) throw new Error(`Build web tidak ditemukan di ${dist}. Jalankan \`npm run build\` dulu.`);

  // Nama file di /assets memuat hash, aman di-cache lama; index.html tidak.
  app.useStaticAssets(path.join(dist, 'assets'), { prefix: '/assets', immutable: true, maxAge: '1y' });
  app.useStaticAssets(dist, { index: false });
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (isApi(req.originalUrl) || (req.method !== 'GET' && req.method !== 'HEAD')) return next();
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(index);
  });
}
