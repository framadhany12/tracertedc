import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

// Proxy membuat API satu origin dengan web, sehingga cookie refresh SameSite=Strict ikut terkirim.
export default defineConfig({
  plugins: [react()],
  // Paket shared dibangun sebagai CommonJS untuk Nest; web memakai sumber TS-nya langsung.
  resolve: { alias: { '@tracer/shared': fileURLToPath(new URL('../../packages/shared/src/index.ts', import.meta.url)) } },
  server: { port: 5173, proxy: { '/api': { target: 'http://localhost:3000', ws: true } } },
});
