import { fileURLToPath } from 'node:url';

// Path config eksplisit: Vite juga dijalankan dari proses API (cwd apps/api), bukan hanya dari apps/web.
export default {
  plugins: { tailwindcss: { config: fileURLToPath(new URL('./tailwind.config.js', import.meta.url)) }, autoprefixer: {} },
};
